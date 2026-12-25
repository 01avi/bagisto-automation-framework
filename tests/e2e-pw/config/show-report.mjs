import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const root = resolve("tests/e2e-pw/playwright-report");
const runs = existsSync(root) ? readdirSync(root, { withFileTypes: true }) : [];
const latest = runs
    .filter(
        (entry) => entry.isDirectory() && /^\d+-[a-f0-9-]+$/.test(entry.name),
    )
    .map((entry) => entry.name)
    .sort()
    .reverse()
    .find((name) => existsSync(resolve(root, name, "index.html")));

const folder = latest ? resolve(root, latest) : root;

if (!existsSync(resolve(folder, "index.html"))) {
    console.error("[e2e-pw] No HTML report found for this package.");
    process.exit(1);
}

const cli = createRequire(resolve("package.json")).resolve(
    "@playwright/test/cli",
);
const result = spawnSync(
    process.execPath,
    [cli, "show-report", folder, ...process.argv.slice(2)],
    { stdio: "inherit" },
);

process.exitCode = result.status ?? 1;
