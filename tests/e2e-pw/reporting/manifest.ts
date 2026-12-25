import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const databases = ["mysql", "mariadb", "pgsql"] as const;
export const suites = ["Installer", "Admin", "Shop"] as const;
export const statuses = [
    "passed",
    "failed",
    "timedOut",
    "interrupted",
    "skipped",
] as const;
export const media = ["screenshot", "video", "trace"] as const;
export const day = 86400000;
export const retention = { evidence: 7, reports: 30, history: 180 };

export interface Identity {
    repository: string;
    run: string;
    generation: string;
    revision: string;
}

export interface Slot {
    suite: (typeof suites)[number];
    database: (typeof databases)[number];
    locale: "en" | "ar";
    index: number;
    total: number;
}

export interface Attempt {
    retry: number;
    status: (typeof statuses)[number];
    ms: number;
    media: (typeof media)[number][];
}

export interface Case {
    id: string;
    expected: Attempt["status"];
    attempts: Attempt[];
}

export interface Manifest extends Identity, Slot {
    version: 1;
    started: number;
    inventory: string;
    status:
        | "setup"
        | "running"
        | "passed"
        | "failed"
        | "timedout"
        | "interrupted";
    exit: number | null;
    errors: number;
    cases: Case[];
}

/** Enumerate independent stores and locale-specific installers before reading uploads. */
export function plan(): Slot[] {
    const slots: Slot[] = [];
    for (const database of databases) {
        for (const locale of ["en", "ar"] as const)
            slots.push({
                database,
                locale,
                suite: "Installer",
                index: 1,
                total: 1,
            });
        for (const suite of ["Admin", "Shop"] as const) {
            for (let index = 1; index <= 10; index++)
                slots.push({ database, locale: "en", suite, index, total: 10 });
        }
    }
    return slots;
}

/** Name a unique partition within a single GitHub run attempt. */
export function key(slot: Slot) {
    return [
        slot.suite,
        slot.database,
        slot.locale,
        slot.index,
        slot.total,
    ].join("-");
}

/** Reject untrusted values before constructing identifiers or filesystem paths. */
export function identity(): Identity {
    const {
        GITHUB_REPOSITORY_ID: repository = "",
        GITHUB_RUN_ID: run = "",
        GITHUB_RUN_ATTEMPT: generation = "",
        GITHUB_SHA: revision = "",
    } = process.env;
    if (
        ![repository, run, generation].every((value) =>
            /^[1-9]\d{0,19}$/.test(value),
        )
        || !/^[a-f0-9]{40}$/.test(revision)
    ) {
        throw new Error("Invalid CI identity");
    }
    return { repository, run, generation, revision };
}

/** Hash the full unsharded set of Playwright IDs independently of file ordering. */
export function inventory(ids: string[]) {
    return createHash("sha256")
        .update([...ids].sort().join("\n"))
        .digest("hex");
}

/** Use the job-private directory even when Playwright clears its output directory. */
export function directory() {
    if (!process.env.RUNNER_TEMP)
        throw new Error("Missing job scratch directory");
    return join(process.env.RUNNER_TEMP, "qa-manifest");
}

/** Leave a complete previous snapshot if a worker is interrupted during a write. */
export function save(manifest: Manifest) {
    const root = directory();
    mkdirSync(root, { recursive: true, mode: 0o700 });
    const file = join(root, "manifest.json");
    writeFileSync(file + ".tmp", JSON.stringify(manifest), { mode: 0o600 });
    renameSync(file + ".tmp", file);
}

/** Read the current job snapshot shared by the runner and its reporter. */
export function load(): Manifest {
    return JSON.parse(readFileSync(join(directory(), "manifest.json"), "utf8"));
}
