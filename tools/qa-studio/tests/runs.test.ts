import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import { scheduler } from "../server/runs.ts";
import { fingerprint, type launch } from "../worker/runner.ts";
import { defaults, failedIds, stats, type Entry } from "../contracts/run.ts";
const manifest = fingerprint();
const cases: Entry[] = ["a", "b", "c"].map((id) => ({
    id,
    owner: "Admin",
    file: "auth.spec.ts",
    path: [id],
    line: 1,
    tags: [],
    module: "auth",
    expected: "passed",
}));
const request = () => ({
    ids: ["a", "b"],
    manifest,
    parent: "",
    options: defaults,
    environment: "pilot-8011",
    browser: "chromium",
    key: randomUUID(),
});
const ready = async () => ({ at: Date.now(), ready: true });
async function until(check: () => boolean) {
    for (let i = 0; i < 200 && !check(); i++) await wait(20);
    assert.ok(check());
}
async function fixture(
    execute: typeof launch,
    task: (q: ReturnType<typeof scheduler>, dir: string) => Promise<void>,
) {
    const dir = mkdtempSync(join(tmpdir(), "studio-"));
    const q = scheduler(cases, manifest, dir, ready, execute);
    try {
        await task(q, dir);
    } finally {
        await q.close();
        rmSync(dir, { recursive: true, force: true });
    }
}
test("reject stale, duplicate, injected, oversized and unauthorized choices before running", async () => {
    await fixture(
        async () => {
            throw Error();
        },
        async (q) => {
            for (const change of [
                { manifest: "old" },
                { ids: [] },
                { ids: ["a", "a"] },
                { ids: ["--grep"] },
                { ids: Array.from({ length: 101 }, (_, i) => String(i)) },
                { browser: "webkit" },
                { environment: "production" },
                { command: "arbitrary" },
                { options: { ...defaults, workers: 2 } },
                { options: { ...defaults, retries: -1 } },
            ])
                assert.throws(() =>
                    q.enqueue("operator", { ...request(), ...change }),
                );
            assert.equal(q.snapshot().jobs.length, 0);
        },
    );
});
test("duplicate submissions, persisted events, final failed-only reruns and linked attempts", async () => {
    const seen: string[][] = [];
    await fixture(
        async (_w, _s, _d, rows, _opts, list, send) => {
            seen.push(rows.map((c) => c.id));
            if (!list)
                for (const c of rows)
                    send("attempt", {
                        id: c.id,
                        status:
                            c.id === "b" && rows.length === 2
                                ? "failed"
                                : "passed",
                        expected: "passed",
                        retry: 0,
                    });
            return !list && rows.length === 2 ? "failed" : "passed";
        },
        async (q, dir) => {
            const body = request(),
                id = q.enqueue("operator", body);
            assert.equal(q.enqueue("operator", body), id);
            assert.throws(() => q.enqueue("operator", { ...body, ids: ["a"] }));
            await until(() => !!q.find(id).ended);
            assert.deepEqual(failedIds(q.find(id)), ["b"]);
            assert.equal(stats(q.find(id)).rate, "50%");
            assert.throws(() =>
                q.enqueue("operator", { ...request(), parent: id }),
            );
            const next = q.enqueue("operator", {
                ...request(),
                parent: id,
                ids: ["b"],
            });
            await until(() => !!q.find(next).ended);
            assert.equal(q.find(next).state, "passed");
            assert.deepEqual(seen, [["a", "b"], ["a", "b"], ["b"], ["b"]]);
            const [first, ...rest] = q.events(id, 0);
            assert.deepEqual(q.events(id, Number(first.seq)), rest);
            const db = new DatabaseSync(join(dir, "studio.sqlite"));
            assert.equal(db.prepare("SELECT * FROM lease").get(), undefined);
            db.close();
        },
    );
});
test("serial lease, queued stop, process cancellation, quarantine and recovery", async () => {
    await fixture(
        async (w, _s, _dir, _rows, _opts, list) => {
            if (list) return "passed";
            const p = (w.child = spawn(
                process.execPath,
                ["-e", "setInterval(()=>{},1000)"],
                { windowsHide: true, detached: process.platform !== "win32" },
            ));
            await once(p, "close");
            throw Error();
        },
        async (q) => {
            const a = q.enqueue("maintainer", request()),
                b = q.enqueue("operator", request());
            await until(() => q.find(a).state === "running");
            assert.equal(q.find(b).state, "queued");
            assert.throws(() => q.cancel("operator", a));
            q.cancel("operator", b);
            q.cancel("maintainer", a);
            await until(() => !!q.find(a).ended);
            assert.equal(q.find(b).state, "cancelled");
            assert.equal(q.find(a).state, "cancelled");
            assert.equal(q.snapshot().hold, true);
            assert.throws(() => q.enqueue("operator", request()));
            q.release();
            assert.equal(q.snapshot().hold, false);
        },
    );
});
test("forced worker exit never counts as a pass and restart fences abandoned leases", async () => {
    const dir = mkdtempSync(join(tmpdir(), "studio-"));
    const q = scheduler(
        cases,
        manifest,
        dir,
        ready,
        async (w, _s, _dir, _rows, _opts, list) => {
            if (list) return "passed";
            const p = (w.child = spawn(
                process.execPath,
                ["-e", "process.exit(9)"],
                { windowsHide: true },
            ));
            await once(p, "close");
            throw Error("Worker lost");
        },
    );
    const id = q.enqueue("operator", request());
    await until(() => !!q.find(id).ended);
    assert.equal(q.find(id).state, "interrupted");
    assert.deepEqual(failedIds(q.find(id)), []);
    await q.close();
    const db = new DatabaseSync(join(dir, "studio.sqlite"));
    db.exec(
        "UPDATE jobs SET payload=json_set(payload,'$.state','running','$.ended',0); DELETE FROM prefs",
    );
    db.prepare("INSERT INTO lease VALUES(1,?,0)").run(id);
    db.close();
    const recovered = scheduler(cases, manifest, dir);
    try {
        assert.equal(recovered.find(id).state, "interrupted");
        assert.equal(recovered.snapshot().hold, true);
        assert.equal(recovered.events(id, 0).at(-1)?.message, "interrupted");
    } finally {
        await recovered.close();
        rmSync(dir, { recursive: true, force: true });
    }
});
