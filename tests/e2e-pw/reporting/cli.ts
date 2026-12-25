import { spawnSync } from "node:child_process";
import {
    appendFileSync,
    lstatSync,
    mkdirSync,
    readFileSync,
    readdirSync,
    writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { identity, key, load, plan, save, type Slot } from "./manifest.ts";
import { markdown, merge } from "./merge.ts";

const root = fileURLToPath(new URL("../../../", import.meta.url));

/** Persist setup failure evidence before package installation or application provisioning. */
function begin(slot: Slot) {
    save({
        ...identity(),
        ...slot,
        version: 1,
        started: Date.now(),
        inventory: "",
        status: "setup",
        exit: null,
        errors: 0,
        cases: [],
    });
}

/** Execute only the pinned package CLI with a matrix slot selected from the fixed plan. */
function launch(slot: Slot, discovery: boolean) {
    const cwd = join(root, "packages", "Webkul", slot.suite);
    const reporter = join(root, "tests", "e2e-pw", "reporting", "events.ts");
    const cli = join(cwd, "node_modules", "@playwright", "test", "cli.js");
    const args = [
        cli,
        "test",
        "--config=tests/e2e-pw/playwright.config.ts",
        "--output",
        join(process.env.RUNNER_TEMP!, "qa-test-results", key(slot)),
    ];
    if (slot.suite === "Installer") args.push("--grep", "@" + slot.locale);
    if (discovery) args.push("--list");
    else if (slot.total > 1)
        args.push("--shard", slot.index + "/" + slot.total);
    const blob = !discovery && process.env.QA_PRIVATE === "1";
    args.push("--reporter=" + reporter + (blob ? ",blob" : ""));
    const result = spawnSync(process.execPath, args, {
        cwd,
        stdio: "inherit",
        shell: false,
        env: {
            ...process.env,
            QA_DISCOVERY: discovery ? "1" : "0",
            PLAYWRIGHT_BLOB_OUTPUT_DIR: join(
                process.env.RUNNER_TEMP!,
                "qa-private",
            ),
            PLAYWRIGHT_BLOB_OUTPUT_FILE: "",
            PLAYWRIGHT_BLOB_OUTPUT_NAME: key(slot) + ".zip",
        },
    });
    return result.status ?? 1;
}

/** Treat unreadable, missing, oversized and symlinked uploads as invalid evidence. */
function uploads(folder: string): unknown[] {
    return readdirSync(folder, { withFileTypes: true }).map((entry) => {
        if (!entry.isDirectory()) return null;
        try {
            const file = join(folder, entry.name, "manifest.json");
            const stat = lstatSync(file);
            if (!stat.isFile() || stat.size > 5_000_000) return null;
            return JSON.parse(readFileSync(file, "utf8"));
        } catch {
            return null;
        }
    });
}

/** Publish aggregates without reading or rendering any raw diagnostic attachment. */
async function main() {
    const [command, arg] = process.argv.slice(2);
    if (command === "begin" || command === "run") {
        const slot = plan().find((row) => key(row) === arg);
        if (!slot) throw new Error("Unknown matrix job");
        begin(slot);
        if (command === "begin") return;
        const exit = launch(slot, true) || launch(slot, false);
        const record = load();
        save({ ...record, exit });
        process.exitCode =
            exit || (record.status === "passed" && !record.errors ? 0 : 1);
        return;
    }
    if (command === "merge") {
        const result = merge(identity(), uploads(resolve(arg)));
        const dest = join(process.env.RUNNER_TEMP!, "qa-summary");
        mkdirSync(dest, { recursive: true });
        writeFileSync(
            join(dest, "summary.json"),
            JSON.stringify(result, null, 2),
        );
        const text = markdown(result);
        writeFileSync(join(dest, "summary.md"), text);
        if (process.env.GITHUB_STEP_SUMMARY)
            appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
        console.log(text);
        process.exitCode = result.ok ? 0 : 1;
        return;
    }
    if (!["import", "read", "purge"].includes(command))
        throw new Error("Unknown reporting command");
    const { openHistory, storeRun, readRun, purge } =
        await import("./history.ts");
    const db = openHistory(join(homedir(), ".bagisto-qa-history"));
    try {
        const removed = purge(db);
        if (command === "purge")
            console.log("Expired records removed", removed);
        else if (command === "import")
            console.log(storeRun(db, merge(identity(), uploads(resolve(arg)))));
        else console.log(markdown(readRun(db, identity())));
    } finally {
        db.close();
    }
}

main().catch(() => {
    console.error(
        "QA reporting failed. Check the command, job identity, input directory, retention and local access.",
    );
    process.exitCode = 1;
});
