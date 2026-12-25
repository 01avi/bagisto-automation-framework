import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openHistory, purge, readRun, storeRun } from "./history.ts";
import { day, inventory, key, plan, type Manifest } from "./manifest.ts";
import { markdown, merge } from "./merge.ts";
import { render } from "./render.ts";

const id = {
    repository: "42",
    run: "600",
    generation: "2",
    revision: "a".repeat(40),
};
const now = Date.UTC(2026, 11, 20);

/** Exercise the entire plan with synthetic IDs rather than running production suites. */
function fixture(): Manifest[] {
    const testId = (index: number) =>
        "a".repeat(20) + "-" + String(index).padStart(20, "0");
    return plan().map((slot) => ({
        ...id,
        ...slot,
        version: 1,
        started: now,
        inventory: inventory(
            Array.from({ length: slot.total }, (_, i) => testId(i + 1)),
        ),
        status: "passed",
        exit: 0,
        errors: 0,
        cases: [
            {
                id: testId(slot.index),
                expected: "passed",
                attempts: [{ status: "passed", ms: 15, retry: 0, media: [] }],
            },
        ],
    }));
}

test("six installer jobs and sixty seeded shards reconcile in any upload order", () => {
    const files = fixture();
    assert.equal(new Set(files.map(key)).size, 66);
    const result = merge(id, files, now);
    assert.equal(result.ok, true);
    assert.equal(result.counts.cases, 66);
    assert.equal(result.counts.passed, 66);
    assert.equal(result.counts.attemptMs, 990);
    assert.deepEqual(merge(id, files.reverse(), now), result);
});

test("a duplicate cannot substitute for a lost upload or a lost case", () => {
    const files = fixture();
    files[0] = files[1];
    files[3].cases = files[2].cases;
    const result = merge(id, files, now);
    for (const prefix of [
        "missing:",
        "duplicate:",
        "duplicate-case:",
        "inventory-mismatch:",
    ])
        assert.ok(result.issues.some((issue) => issue.startsWith(prefix)));
    assert.equal(result.ok, false);
});

test("invalid input, expired uploads and mismatched generations or revisions are rejected", () => {
    for (const change of [
        { suite: { toString: null } },
        { revision: "b".repeat(40) },
        { generation: "3" },
        { repository: "99" },
        { run: "89" },
        { started: now - 30 * day },
        { version: 2 },
        { cases: [{}] },
    ]) {
        const files = fixture();
        Object.assign(files[0], change);
        assert.ok(
            merge(id, files, now).issues.includes(
                "invalid-or-expired-manifest",
            ),
        );
    }
});

test("setup failures, runner errors, missing attempts and nonzero exits block publication gates", () => {
    for (const change of [
        { status: "setup", exit: null, cases: [] },
        { errors: 1 },
        { exit: 3 },
        { status: "timedout" },
        { status: "interrupted" },
    ]) {
        const files = fixture();
        Object.assign(files[0], change);
        assert.equal(merge(id, files, now).ok, false);
    }
    const files = fixture();
    files[0].cases[0].attempts = [];
    assert.equal(merge(id, files, now).counts.unfinished, 1);
});

test("recovering on retry records both attempts and blocks a clean pass", () => {
    const files = fixture();
    files[0].cases[0].attempts = [
        {
            retry: 0,
            status: "failed",
            ms: 30,
            media: ["video", "trace", "screenshot"],
        },
        { retry: 1, status: "passed", ms: 10, media: [] },
    ];
    const result = merge(id, files, now);
    assert.equal(result.ok, false);
    assert.equal(result.counts.flaky, 1);
    assert.equal(result.counts.attempts, 67);
    assert.equal(result.counts.passed, 65);
    assert.equal(result.counts.trace, 1);
    files[0].cases[0].attempts[1].retry = 3;
    assert.ok(
        merge(id, files, now).issues.includes("invalid-or-expired-manifest"),
    );
});

test("unplanned skips fail while only the explicitly optional Shop contract may skip", () => {
    const files = fixture();
    const item = files[0].cases[0];
    item.attempts[0].status = "skipped";
    item.expected = "skipped";
    assert.equal(merge(id, files, now).ok, false);
    const slot = { ...files[0], suite: "Shop" as const };
    item.id = "2bf94585004caaddd760-d3fe49a1af0c25312ec0";
    slot.inventory = inventory([item.id]);
    const result = merge(id, [slot], now, [
        { suite: "Shop", locale: "en", database: "mysql", index: 1, total: 1 },
    ]);
    assert.equal(result.ok, true);
    assert.equal(result.counts.allowedSkips, 1);
});

test("expected failures, unexpected passes, timeouts and interrupted tests remain distinct", () => {
    const files = fixture();
    files[0].cases[0].expected = "failed";
    files[1].cases[0].expected = "failed";
    files[1].cases[0].attempts[0].status = "failed";
    files[2].cases[0].attempts[0].status = "timedOut";
    files[3].cases[0].attempts[0].status = "interrupted";
    const { counts, ok } = merge(id, files, now);
    assert.equal(ok, false);
    assert.equal(counts.expectedFailures, 1);
    assert.equal(counts.unexpectedPasses, 1);
    assert.equal(counts.failed, 1);
    assert.equal(counts.unfinished, 1);
});

test("public output never echoes an uploaded title, error, path or extra property", () => {
    const files = fixture();
    Object.assign(files[0], { note: "PRIVATE_VALUE" });
    Object.assign(files[0].cases[0], { title: "PRIVATE_VALUE" });
    Object.assign(files[0].cases[0].attempts[0], {
        error: "PRIVATE_VALUE",
        path: "PRIVATE_VALUE",
    });
    const result = merge(id, files, now);
    assert.doesNotMatch(
        JSON.stringify(result) + markdown(result),
        /PRIVATE_VALUE/,
    );
});

test("replay, access boundaries, report expiry and aggregate purge survive reopening SQLite", () => {
    const root = mkdtempSync(join(tmpdir(), "qa-history-"));
    let db = openHistory(root);
    try {
        const result = merge(id, fixture(), now);
        assert.throws(
            () => storeRun(db, merge(id, fixture().slice(1), now), now),
            /incomplete/,
        );
        assert.throws(
            () =>
                storeRun(db, merge(id, [...fixture(), fixture()[0]], now), now),
            /invalid/,
        );
        assert.equal(storeRun(db, result, now), "inserted");
        db.close();
        db = openHistory(root);
        assert.equal(storeRun(db, result, now), "unchanged");
        assert.throws(
            () => storeRun(db, { ...result, ok: false }, now),
            /Conflicting/,
        );
        assert.throws(() => storeRun(db, result, now + 30 * day), /expired/);
        assert.throws(
            () => readRun(db, { ...id, repository: "8" }, now),
            /unavailable/,
        );
        assert.throws(
            () => readRun(db, { ...id, revision: "b".repeat(40) }, now),
            /unavailable/,
        );
        assert.deepEqual(readRun(db, id, now + 179 * day), result);
        assert.throws(() => readRun(db, id, now + 180 * day), /unavailable/);
        assert.equal(purge(db, now + 180 * day), 1);
        assert.equal(purge(db, now + 180 * day), 0);
    } finally {
        db.close();
        rmSync(root, { recursive: true, force: true });
    }
});

test("a complete failed run remains available for investigation", () => {
    const root = mkdtempSync(join(tmpdir(), "qa-failed-"));
    const db = openHistory(root);
    try {
        const files = fixture();
        files[0].cases[0].attempts[0].status = "failed";
        files[0].status = "failed";
        files[0].exit = 1;
        const result = merge(id, files, now);
        assert.equal(result.ok, false);
        assert.equal(storeRun(db, result, now), "inserted");
        assert.equal(readRun(db, id, now).counts.failed, 1);
    } finally {
        db.close();
        rmSync(root, { recursive: true, force: true });
    }
});

test("missing browser evidence prevents a partial group from rendering", () => {
    const root = mkdtempSync(join(tmpdir(), "qa-private-"));
    try {
        writeFileSync(join(root, "marker"), "");
        assert.deepEqual(render(root, "unused", plan().slice(2, 12)), [
            "Admin-mysql-en",
        ]);
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
});
