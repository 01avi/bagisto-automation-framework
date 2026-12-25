import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
    readFileSync,
    mkdirSync,
    writeFileSync,
    readdirSync,
    symlinkSync,
    statSync,
    rmSync,
} from "node:fs";
import { join, dirname, resolve } from "node:path";
import { homedir } from "node:os";
import { parseEnv } from "node:util";
import {
    check,
    type Entry,
    type Owner,
    type Options,
} from "../contracts/run.ts";
export const root = resolve(import.meta.dirname, "../../..");
export const home = join(homedir(), ".bagisto-qa-studio");
export const origin = "http://127.0.0.1:8011";
export const suites: Owner[] = ["Admin", "Shop"];
const work = join(home, "work", randomUUID());
const rel = (s: Owner) => "packages/Webkul/" + s;
export const revision = spawnSync("git", ["rev-parse", "HEAD"], {
    cwd: root,
    encoding: "utf8",
}).stdout.trim();
check(/^[0-9a-f]{40}$/.test(revision));
export function fingerprint(copy = false) {
    const hash = createHash("sha256").update(revision);
    function scan(path: string) {
        for (const item of readdirSync(join(root, path), {
            withFileTypes: true,
        }).sort((a, b) => a.name.localeCompare(b.name))) {
            if (
                item.name.startsWith(".") ||
                [
                    "node_modules",
                    "playwright-report",
                    "test-results",
                    "baselines",
                ].includes(item.name)
            )
                continue;
            const file = path + "/" + item.name;
            if (item.isDirectory()) {
                scan(file);
                continue;
            }
            if (
                !item.isFile() ||
                !(
                    /\.ts$|\/tsconfig.*\.json$/.test(file) ||
                    file.includes("/data/")
                )
            )
                continue;
            const content = readFileSync(join(root, file));
            hash.update(file).update(content);
            if (copy) {
                const dest = join(work, file);
                mkdirSync(dirname(dest), { recursive: true });
                writeFileSync(dest, content);
            }
        }
    }
    scan("tests/e2e-pw");
    for (const suite of suites) {
        scan(rel(suite) + "/tests/e2e-pw");
        const deps = join(root, rel(suite), "node_modules");
        for (const dep of [
            "@playwright/test",
            "playwright",
            "playwright-core",
            "dotenv",
        ]) {
            const pkg = readFileSync(join(deps, dep, "package.json"));
            if (dep !== "dotenv")
                check(
                    JSON.parse(pkg.toString()).version === "1.59.1",
                    "Playwright version mismatch",
                );
            hash.update(pkg);
        }
        if (copy)
            symlinkSync(
                deps,
                join(work, rel(suite), "node_modules"),
                "junction",
            );
    }
    if (copy)
        writeFileSync(
            join(work, "package.json"),
            '{"type":"module","private":true}',
        );
    return hash.digest("hex");
}
export function cleanWork() {
    rmSync(work, { recursive: true, force: true });
}
export function stop(child: ChildProcess) {
    if (!child.pid || child.exitCode !== null || child.signalCode) return;
    if (process.platform === "win32")
        spawnSync(
            join(process.env.SystemRoot!, "System32", "taskkill.exe"),
            ["/T", "/F", "/PID", String(child.pid)],
            { windowsHide: true, timeout: 5000 },
        );
    else
        try {
            process.kill(-child.pid, "SIGKILL");
        } catch {}
}
export type Runner = { child?: ChildProcess; cancelled?: boolean };
export async function launch(
    worker: Runner,
    suite: Owner,
    dir: string,
    selection: Entry[],
    settings: Options,
    list: boolean,
    notify: (type: string, data: any) => void,
) {
    check(!worker.cancelled);
    const cwd = join(work, rel(suite));
    const calls = join(dir, randomUUID() + ".jsonl");
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    writeFileSync(calls, "");
    const args = [
        join(cwd, "node_modules/@playwright/test/cli.js"),
        "test",
        "--config=tests/e2e-pw/playwright.config.ts",
        "--project=chromium",
        "--workers=1",
        "--reporter=" + join(import.meta.dirname, "reporter.ts"),
        "--output=" + join(dir, suite),
        "--retries=" + settings.retries,
        "--timeout=" + settings.timeout * 1000,
    ];
    if (list) args.push("--list");
    const env: NodeJS.ProcessEnv = {
        APP_URL: origin,
        E2E_PROFILE: "local",
        E2E_STORE: "seeded",
        CI: "1",
        HEADED: String(settings.headed),
        STUDIO_EVENTS: calls,
        STUDIO_SUITE: suite,
        PLAYWRIGHT_HTML_OPEN: "never",
    };
    for (const k of [
        "PATH",
        "SystemRoot",
        "USERPROFILE",
        "HOME",
        "LOCALAPPDATA",
        "TEMP",
        "TMP",
        "TMPDIR",
        "DISPLAY",
        "XAUTHORITY",
        "LANG",
        "COMSPEC",
        "PATHEXT",
    ])
        if (process.env[k]) env[k] = process.env[k];
    if (!list && process.argv.includes("--pilot")) {
        const local = parseEnv(readFileSync(join(root, ".env"), "utf8"));
        for (const k of ["BAGISTO_ADMIN_EMAIL", "BAGISTO_ADMIN_PASSWORD"])
            if (local[k]) env[k] = local[k];
    }
    if (selection.length) {
        const file = calls + ".txt";
        writeFileSync(
            file,
            selection.map((c) => [c.file, ...c.path].join(" › ")).join("\n"),
        );
        args.push("--test-list", file);
        env.STUDIO_IDS = JSON.stringify(selection.map((c) => c.id).sort());
    }
    const child = spawn(process.execPath, args, {
        env,
        cwd,
        stdio: "ignore",
        windowsHide: true,
        detached: process.platform !== "win32",
        shell: false,
    });
    worker.child = child;
    const result = new Promise<number | null>((resolve) => {
        child.once("error", () => resolve(null));
        child.once("close", resolve);
    });
    let seen = 0,
        bad = false,
        end = "",
        selected = false;
    function drain() {
        try {
            check(statSync(calls).size < 5000000);
            const lines = readFileSync(calls, "utf8").split("\n");
            while (seen < lines.length - 1) {
                const { type, data } = JSON.parse(lines[seen++]);
                if (type === "selection") selected = true;
                if (type === "error") bad = true;
                if (type === "end") end = data;
                notify(type, data);
            }
        } catch {
            bad = true;
            stop(child);
        }
    }
    const tick = setInterval(drain, 250);
    const limit = setTimeout(
        () => {
            bad = true;
            stop(child);
        },
        list ? 90000 : 7200000,
    );
    const code = await result;
    clearInterval(tick);
    clearTimeout(limit);
    drain();
    worker.child = undefined;
    check(
        !worker.cancelled &&
            !bad &&
            selected &&
            ((code === 0 && end === "passed") ||
                (!list && code === 1 && end === "failed")),
        "Runner interrupted or selection changed",
    );
    return end;
}
export async function discover(suite: Owner, settings: Options) {
    let cases: Entry[] = [];
    await launch(
        {},
        suite,
        join(work, "catalog", suite),
        [],
        settings,
        true,
        (type, data) => {
            if (type === "selection") cases = data;
        },
    );
    check(cases.length > 0);
    return cases;
}
