import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import {
    appendFileSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
    rmSync,
    writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defaults } from "../contracts/run.ts";
import { scheduler } from "../server/runs.ts";
import { snapshot, restore } from "../server/recovery.ts";
import { openHistory } from "../../../tests/e2e-pw/reporting/history.ts";
const studio = ".bagisto-qa-studio";
const day = 86400000;

test("snapshot, restore and roll back both metadata stores without copying evidence", async (t) => {
    const root = mkdtempSync(join(tmpdir(), "studio-drill-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const original = join(root, "original"),
        folder = join(root, "backup"),
        target = join(root, "fresh");
    const dir = join(original, studio);
    const service = scheduler([], "demo", dir);
    service.configure({ ...defaults, timeout: 60 });
    await service.close();
    const db = new DatabaseSync(join(dir, "studio.sqlite"));
    const insert = db.prepare("INSERT INTO jobs VALUES(?,?,?,?)");
    for (const days of [0, 8, 181]) {
        const id = randomUUID();
        const payload = {
            id,
            state: "passed",
            options: defaults,
            ended: Date.now() - days * day,
        };
        insert.run(id, "viewer", id, JSON.stringify(payload));
        db.prepare("INSERT INTO events(job,at,message) VALUES(?,?,?)").run(
            id,
            payload.ended,
            "passed",
        );
        mkdirSync(join(dir, "evidence", id));
        writeFileSync(
            join(dir, "evidence", id, "private.txt"),
            "PRIVATE_MARKER",
        );
    }
    db.close();
    const history = openHistory(join(original, ".bagisto-qa-history"));
    history
        .prepare("INSERT INTO runs VALUES(?,?,?,?,?,?)")
        .run("1", "2", "1", "a".repeat(40), Date.now(), "{}");
    history.close();
    const records = snapshot(original, folder);
    assert.deepEqual(
        records.map((r) => r.rows),
        [3, 1],
    );
    assert.throws(() => snapshot(original, folder));
    assert.deepEqual(readdirSync(folder).sort(), [
        "manifest.json",
        "runs.sqlite",
        "studio.sqlite",
    ]);
    assert.throws(() => restore(folder, original), /without dashboard/);
    assert.deepEqual(restore(folder, target), records);
    assert.ok(!existsSync(join(target, studio, "evidence")));
    const q = scheduler([], "demo", join(target, studio));
    try {
        assert.equal(q.snapshot().jobs.length, 2);
        assert.equal(q.prefs().timeout, 60);
        q.configure(defaults);
    } finally {
        await q.close();
    }
    const rollback = scheduler([], "demo", dir);
    try {
        assert.equal(rollback.prefs().timeout, 60);
        assert.equal(readdirSync(join(dir, "evidence")).length, 1);
        assert.equal(rollback.snapshot().jobs.length, 2);
    } finally {
        await rollback.close();
    }
    const verify = new DatabaseSync(join(dir, "studio.sqlite"), {
        readOnly: true,
    });
    assert.equal(
        verify.prepare("SELECT COUNT(*) AS n FROM events").get()?.n,
        2,
    );
    verify.close();
    appendFileSync(join(folder, "runs.sqlite"), "damage");
    const rejected = join(root, "rejected");
    assert.throws(() => restore(folder, rejected), /mismatch/);
    assert.equal(existsSync(rejected), false);
});

test("maintenance rejects an abandoned lease until the scheduler recovers it", async (t) => {
    const root = mkdtempSync(join(tmpdir(), "studio-lease-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const dir = join(root, studio);
    const q = scheduler([], "demo", dir);
    await q.close();
    const db = new DatabaseSync(join(dir, "studio.sqlite"));
    db.exec("INSERT INTO lease VALUES (1,'abandoned',0)");
    db.close();
    assert.throws(
        () => snapshot(root, join(root, "snapshot")),
        /active leases/,
    );
    const recovered = scheduler([], "demo", dir);
    try {
        assert.equal(recovered.snapshot().hold, true);
    } finally {
        await recovered.close();
    }
});
