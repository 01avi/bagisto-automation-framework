import { spawnSync } from "node:child_process";
import { copyFileSync, lstatSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { key, plan, type Slot } from "./manifest.ts";

/** Render each complete partition separately to avoid merging unrelated project IDs. */
export function render(temp: string, cli: string, slots: Slot[]) {
    const groups = new Map<string, string[]>();
    for (const slot of slots) {
        const group = [slot.suite, slot.database, slot.locale].join("-");
        const names = groups.get(group) ?? [];
        names.push(key(slot) + ".zip");
        groups.set(group, names);
    }
    const failed: string[] = [];
    for (const [group, names] of groups) {
        const files = names.map((name) => join(temp, "private", name));
        if (
            !files.every((file) =>
                lstatSync(file, { throwIfNoEntry: false })?.isFile(),
            )
        ) {
            failed.push(group);
            continue;
        }
        const input = join(temp, "qa-render-input", group);
        mkdirSync(input, { recursive: true, mode: 0o700 });
        for (const name of names)
            copyFileSync(join(temp, "private", name), join(input, name));
        const output = join(temp, "qa-html", group);
        const result = spawnSync(
            process.execPath,
            [cli, "merge-reports", "--reporter=html", input],
            {
                shell: false,
                stdio: "ignore",
                env: {
                    ...process.env,
                    PLAYWRIGHT_HTML_OPEN: "never",
                    PLAYWRIGHT_HTML_OUTPUT_DIR: output,
                },
            },
        );
        if (
            result.status !== 0
            || !lstatSync(join(output, "index.html"), {
                throwIfNoEntry: false,
            })?.isFile()
        )
            failed.push(group);
    }
    return failed;
}

if (process.env.QA_RENDER === "1") {
    const temp = process.env.RUNNER_TEMP;
    if (!temp || process.env.QA_PRIVATE !== "1")
        throw new Error("Private evidence disabled");
    const failed = render(
        temp,
        join(temp, "render", "node_modules", "@playwright", "test", "cli.js"),
        plan(),
    );
    if (failed.length) {
        console.error("Missing or invalid private reports:", failed.join(", "));
        process.exitCode = 1;
    }
}
