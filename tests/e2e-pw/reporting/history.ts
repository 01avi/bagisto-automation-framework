import { DatabaseSync } from "node:sqlite";
import { chmodSync, existsSync, lstatSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { day, retention, type Identity } from "./manifest.ts";
import type { merge } from "./merge.ts";

/** Restrict the local history to a private user directory and a regular database file. */
export function openHistory(root: string) {
    mkdirSync(root, { recursive: true, mode: 0o700 });
    const path = join(root, "runs.sqlite");
    for (const entry of [root, path]) {
        const info = lstatSync(entry, { throwIfNoEntry: false });
        if (!info) continue;
        if (
            info.isSymbolicLink()
            || (entry === root
                ? !info.isDirectory()
                : !info.isFile() || info.nlink !== 1)
        )
            throw new Error("Unsafe history location");
        if (
            process.getuid
            && (info.uid !== process.getuid() || (info.mode & 0o077) !== 0)
        )
            throw new Error("History is not owner-only");
    }
    const create = !existsSync(path);
    const db = new DatabaseSync(path);
    if (create) chmodSync(path, 0o600);
    db.exec(
        "PRAGMA secure_delete=ON; CREATE TABLE IF NOT EXISTS runs (repository TEXT, run TEXT, generation TEXT, revision TEXT, started INTEGER, payload TEXT NOT NULL, PRIMARY KEY(repository,run,generation))",
    );
    return db;
}

/** Insert a validated aggregate once and reject conflicting replays of a run attempt. */
export function storeRun(
    db: DatabaseSync,
    summary: ReturnType<typeof merge>,
    now = Date.now(),
) {
    if (
        summary.started <= now - retention.reports * day
        || !summary.received
        || summary.received !== summary.expected
        || summary.issues.some(
            (issue) =>
                issue === "invalid-or-expired-manifest"
                || issue.startsWith("duplicate:"),
        )
    )
        throw new Error(
            "Cannot import incomplete, invalid or expired evidence",
        );
    const { repository, run, generation, revision, started } = summary;
    const payload = JSON.stringify(summary);
    const inserted = db
        .prepare("INSERT OR IGNORE INTO runs VALUES (?,?,?,?,?,?)")
        .run(repository, run, generation, revision, started, payload);
    if (inserted.changes) return "inserted";
    const row = db
        .prepare(
            "SELECT payload FROM runs WHERE repository=? AND run=? AND generation=?",
        )
        .get(repository, run, generation);
    if (row?.payload !== payload) throw new Error("Conflicting history replay");
    return "unchanged";
}

/** Bind reads to repository, revision and run attempt, including the expiry check. */
export function readRun(db: DatabaseSync, id: Identity, now = Date.now()) {
    const row = db
        .prepare(
            "SELECT payload FROM runs WHERE repository=? AND run=? AND generation=? AND revision=? AND started>?",
        )
        .get(
            id.repository,
            id.run,
            id.generation,
            id.revision,
            now - retention.history * day,
        );
    if (!row) throw new Error("Run unavailable");
    return JSON.parse(String(row.payload)) as ReturnType<typeof merge>;
}

/** Remove expired aggregate records independently of the hosted artifact lifecycle. */
export function purge(db: DatabaseSync, now = Date.now()) {
    return db
        .prepare("DELETE FROM runs WHERE started<=?")
        .run(now - retention.history * day).changes;
}
