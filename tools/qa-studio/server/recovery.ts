import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import {
    constants,
    chmodSync,
    copyFileSync,
    existsSync,
    lstatSync,
    mkdirSync,
    readFileSync,
    writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { check, options, type Run } from "../contracts/run.ts";
const studio = ".bagisto-qa-studio/studio.sqlite";
const history = ".bagisto-qa-history/runs.sqlite";

function digest(file: string) {
    const stat = lstatSync(file);
    check(
        stat.isFile() && stat.nlink === 1,
        "Regular private database required",
    );
    return createHash("sha256").update(readFileSync(file)).digest("hex");
}

function inspect(file: string, kind: string, output?: string) {
    check(lstatSync(file).isFile(), "Unsafe source");
    const db = new DatabaseSync(file, { readOnly: true });
    try {
        db.exec("PRAGMA trusted_schema=OFF");
        check(
            db.prepare("PRAGMA integrity_check").get()?.integrity_check ===
                "ok" && !db.prepare("PRAGMA foreign_key_check").get(),
            "Database integrity check failed",
        );
        const count = (table: string) =>
            Number(db.prepare("SELECT count(*) AS n FROM " + table).get()?.n);
        let rows;
        if (kind === studio) {
            check(count("lease") === 0, "Resolve active leases first");
            count("audit");
            count("prefs");
            count("events");
            for (const row of db.prepare("SELECT id,payload FROM jobs").all()) {
                const r: Run = JSON.parse(String(row.payload));
                check(
                    r.id === row.id &&
                        /^[0-9a-f-]{36}$/.test(r.id) &&
                        r.ended > 0 &&
                        [
                            "blocked",
                            "cancelled",
                            "failed",
                            "passed",
                            "review",
                            "interrupted",
                        ].includes(r.state),
                    "Invalid or unfinished run",
                );
                options(r.options);
            }
            rows = count("jobs");
        } else {
            db.prepare(
                "SELECT repository,run,generation,revision,started,payload FROM runs LIMIT 1",
            ).get();
            rows = count("runs");
        }
        if (output) db.prepare("VACUUM INTO ?").run(output);
        return rows;
    } finally {
        db.close();
    }
}

/** Create a new metadata-only snapshot after the service stops. */
export function snapshot(profile: string, folder: string) {
    mkdirSync(folder, { mode: 0o700 });
    const records = [];
    for (const kind of [studio, history]) {
        const source = join(profile, kind);
        if (kind === history && !existsSync(source)) continue;
        const file = join(folder, kind.split("/")[1]);
        const rows = inspect(source, kind, file);
        chmodSync(file, 0o600);
        check(inspect(file, kind) === rows, "Snapshot incomplete");
        records.push({ kind, rows, sha256: digest(file) });
    }
    writeFileSync(
        join(folder, "manifest.json"),
        JSON.stringify({ version: 1, created: Date.now(), records }, null, 2),
        { mode: 0o600, flag: "wx" },
    );
    return records;
}

/** Verify every snapshot before creating storage in a fresh recovery profile. */
export function restore(folder: string, profile: string) {
    const { version, records } = JSON.parse(
        readFileSync(join(folder, "manifest.json"), "utf8"),
    );
    check(
        version === 1 &&
            Array.isArray(records) &&
            records[0]?.kind === studio &&
            (records.length === 1 ||
                (records.length === 2 && records[1].kind === history)),
        "Invalid snapshot",
    );
    for (const kind of [studio, history])
        check(
            !existsSync(join(profile, kind.split("/")[0])),
        "Use a profile without dashboard or CI storage",
        );
    for (const row of records) {
        const file = join(folder, row.kind.split("/")[1]);
        check(
            digest(file) === row.sha256 && inspect(file, row.kind) === row.rows,
            "Snapshot mismatch",
        );
    }
    mkdirSync(profile, { recursive: true, mode: 0o700 });
    for (const row of records) {
        const [dir, file] = row.kind.split("/");
        const dest = join(profile, dir, file);
        mkdirSync(join(profile, dir), { mode: 0o700 });
        copyFileSync(join(folder, file), dest, constants.COPYFILE_EXCL);
        chmodSync(dest, 0o600);
        check(digest(dest) === row.sha256, "Restore mismatch");
    }
    return records;
}
