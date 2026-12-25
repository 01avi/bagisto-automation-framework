import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import {
    readFileSync,
    rmSync,
    mkdirSync,
    existsSync,
    lstatSync,
} from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
    home,
    origin,
    revision,
    suites,
    launch,
    fingerprint,
    stop,
    type Runner,
} from "../worker/runner.ts";
import {
    active,
    defaults,
    stats,
    check,
    options,
    select,
    failedIds,
    fields,
    type Run,
    type Entry,
    type Options,
} from "../contracts/run.ts";
import { openHistory, purge } from "../../../tests/e2e-pw/reporting/history.ts";

export function history() {
    const dir = join(homedir(), ".bagisto-qa-history");
    if (!existsSync(join(dir, "runs.sqlite"))) return [];
    const db = openHistory(dir);
    try {
        purge(db);
        return db
            .prepare("SELECT payload FROM runs ORDER BY started DESC LIMIT 100")
            .all()
            .map((row) => {
                const {
                    repository,
                    run,
                    generation,
                    revision,
                    started,
                    ok,
                    expected,
                    received,
                    counts,
                } = JSON.parse(String(row.payload));
                return {
                    repository,
                    run,
                    generation,
                    revision,
                    started,
                    ok,
                    expected,
                    received,
                    counts,
                };
            });
    } finally {
        db.close();
    }
}
const pilot = join(
    process.env.LOCALAPPDATA || homedir(),
    "BagistoQA/test-framework/pilot-8011",
);
export async function probe() {
    const at = Date.now();
    try {
        check(process.platform === "win32" && process.argv.includes("--pilot"));
        const current = readFileSync(join(pilot, "current.txt"), "utf8").trim();
        const pid = Number(
            readFileSync(join(pilot, "server.pid"), "utf8").trim(),
        );
        check(
            /^p3_8011_\d+$/.test(current) &&
                Number.isSafeInteger(pid) &&
                pid > 0,
        );
        const { stdout } = await promisify(execFile)(
            join(
                process.env.SystemRoot!,
                "System32/WindowsPowerShell/v1.0/powershell.exe",
            ),
            [
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                "$p=Get-CimInstance Win32_Process -Filter ('ProcessId='+ (Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort 8011 -State Listen).OwningProcess);if($p.Name -eq 'php.exe' -and $p.CommandLine.Contains('127.0.0.1:8011')){$p.ProcessId}",
            ],
            { windowsHide: true, timeout: 9000 },
        );
        check(Number(stdout.trim()) === pid);
        const response = await fetch(origin, {
            redirect: "error",
            signal: AbortSignal.timeout(15000),
        });
        check(response.ok && /bagisto/i.test(await response.text()));
        return { at, ready: true };
    } catch {
        return { at, ready: false };
    }
}
export function scheduler(
    catalog: Entry[],
    manifest: string,
    dir = home,
    testProbe = probe,
    execute = launch,
) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const db = new DatabaseSync(join(dir, "studio.sqlite"));
    db.exec(readFileSync(join(import.meta.dirname, "../db/001.sql"), "utf8"));
    const get = (key: string) =>
        JSON.parse(
            String(
                db.prepare("SELECT data FROM prefs WHERE id=?").get(key)
                    ?.data ?? "null",
            ),
        );
    const set = (key: string, value: unknown) =>
        db
            .prepare("INSERT OR REPLACE INTO prefs VALUES(?,?)")
            .run(key, JSON.stringify(value));
    const prefs = (): Options => get("options") || defaults;
    const audit = (actor: string, operation: string) =>
        db
            .prepare("INSERT INTO audit VALUES(?,?,?)")
            .run(Date.now(), actor, operation);
    const jobs: Run[] = db
        .prepare("SELECT payload FROM jobs ORDER BY rowid DESC")
        .all()
        .map((j) => JSON.parse(String(j.payload)));
    for (const job of jobs) {
        check(
            /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(job.id),
            "Invalid stored job ID",
        );
        options(job.options);
    }
    const evidence = join(dir, "evidence");
    mkdirSync(evidence, { recursive: true, mode: 0o700 });
    check(lstatSync(evidence).isDirectory(), "Unsafe evidence location");
    const listeners = new Set<(e: any) => void>();
    const find = (id: string) => {
        const job = jobs.find((r) => r.id === id);
        check(job, "Unknown run");
        return job;
    };
    const events = (id: string, after: number) =>
        db
            .prepare(
                "SELECT seq,at,message FROM events WHERE job=? AND seq>? ORDER BY seq",
            )
            .all(id, after);
    function save(r: Run, msg: string) {
        const at = Date.now();
        db.exec("BEGIN IMMEDIATE");
        try {
            db.prepare(
                "INSERT INTO jobs VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload",
            ).run(r.id, r.actor, r.key, JSON.stringify(r));
            const seq = Number(
                db
                    .prepare("INSERT INTO events(job,at,message) VALUES(?,?,?)")
                    .run(r.id, at, msg).lastInsertRowid,
            );
            db.exec("COMMIT");
            for (const send of listeners)
                send({ job: r.id, seq, at, message: msg });
        } catch (err) {
            if (db.isTransaction) db.exec("ROLLBACK");
            throw err;
        }
    }
    function finish(r: Run, state: string) {
        r.state = state;
        r.ended = Date.now();
        save(r, state);
        db.prepare("DELETE FROM lease WHERE job=?").run(r.id);
    }
    function trim() {
        for (const r of jobs.slice()) {
            if (!r.ended) continue;
            if (Date.now() - r.ended > r.options.retention * 86400000) {
                const target = join(evidence, r.id);
                check(
                    lstatSync(evidence).isDirectory(),
                    "Unsafe evidence location",
                );
                if (lstatSync(target, { throwIfNoEntry: false })?.isDirectory())
                    rmSync(target, {
                        recursive: true,
                        force: true,
                    });
            }
            if (Date.now() - r.ended > 180 * 86400000) {
                db.prepare("DELETE FROM jobs WHERE id=?").run(r.id);
                jobs.splice(jobs.indexOf(r), 1);
            }
        }
    }
    const held = db.prepare("SELECT job FROM lease").get();
    if (held) set("hold", true);
    for (const r of jobs.filter((r) => active.includes(r.state)))
        finish(r, "interrupted");
    db.exec("DELETE FROM lease");
    trim();
    const cleaner = setInterval(trim, 3600000);
    let current: Runner | undefined;
    let closing = false;
    async function pump() {
        if (current || closing || get("hold")) return;
        const r = jobs
            .slice()
            .reverse()
            .find((j) => j.state === "queued");
        if (!r) return;
        const worker: Runner = {};
        current = worker;
        db.prepare("INSERT INTO lease VALUES(1,?,?)").run(
            r.id,
            Date.now() + 30000,
        );
        const timer = setInterval(
            () =>
                db
                    .prepare("UPDATE lease SET expires=? WHERE job=?")
                    .run(Date.now() + 30000, r.id),
            5000,
        );
        let executed = false;
        try {
            r.started = Date.now();
            r.state = "starting";
            save(r, "Checking store and selected IDs");
            check(r.manifest === manifest && fingerprint() === manifest);
            check((await testProbe()).ready);
            const out = join(dir, "evidence", r.id);
            const groups = suites
                .map((owner) => ({
                    owner,
                    cases: r.selection.filter((c) => c.owner === owner),
                }))
                .filter((g) => g.cases.length);
            for (const g of groups)
                await execute(
                    worker,
                    g.owner,
                    out,
                    g.cases,
                    r.options,
                    true,
                    () => {},
                );
            check(!worker.cancelled);
            r.state = "running";
            save(r, "Selection verified · Chromium · 1 worker");
            let failed = false;
            for (const g of groups) {
                check(!worker.cancelled && (await testProbe()).ready);
                executed = true;
                const result = await execute(
                    worker,
                    g.owner,
                    out,
                    g.cases,
                    r.options,
                    false,
                    (type, data) => {
                        if (type === "begin" || type === "attempt") {
                            const c = g.cases.find(
                                (item) => item.id === data.id,
                            );
                            check(c);
                            if (type === "attempt") {
                                check(
                                    data.retry ===
                                        r.attempts.filter(
                                            (a) => a.id === data.id,
                                        ).length,
                                );
                                r.attempts.push(data);
                            }
                            save(
                                r,
                                [
                                    g.owner,
                                    c.file + "#" + c.line,
                                    "attempt " + (data.retry + 1),
                                    type === "begin"
                                        ? "started"
                                        : data.status + " · " + data.ms + " ms",
                                ].join("  "),
                            );
                        }
                    },
                );
                if (result === "failed") failed = true;
            }
            const counts = stats(r);
            check(!counts.incomplete && !worker.cancelled);
            finish(
                r,
                failed || counts.failed || counts.unexpected
                    ? "failed"
                    : counts.skipped || counts.flaky
                      ? "review"
                      : "passed",
            );
        } catch {
            if (executed) set("hold", true);
            finish(
                r,
                worker.cancelled
                    ? "cancelled"
                    : executed
                      ? "interrupted"
                      : "blocked",
            );
        } finally {
            clearInterval(timer);
            current = undefined;
            if (!closing) void pump();
        }
    }
    function enqueue(actor: string, body: any) {
        fields(body, [
            "key",
            "manifest",
            "ids",
            "options",
            "parent",
            "environment",
            "browser",
        ]);
        check(
            typeof body.key === "string" &&
                /^[a-f0-9-]{36}$/.test(body.key) &&
                typeof body.parent === "string",
        );
        check(
            body.environment === "pilot-8011" &&
                body.browser === "chromium" &&
                body.manifest === manifest,
        );
        const opts = options(body.options);
        const selection = select(catalog, body.ids);
        if (body.parent) {
            const parent = find(body.parent);
            check(
                parent.manifest === manifest &&
                    parent.state === "failed" &&
                    JSON.stringify(failedIds(parent).sort()) ===
                        JSON.stringify([...body.ids].sort()),
            );
        }
        const prior = jobs.find((j) => j.actor === actor && j.key === body.key);
        if (prior) {
            check(
                prior.manifest === manifest &&
                    prior.parent === body.parent &&
                    JSON.stringify(prior.selection) ===
                        JSON.stringify(selection) &&
                    JSON.stringify(prior.options) === JSON.stringify(opts),
            );
            return prior.id;
        }
        check(
            !closing &&
                !get("hold") &&
                jobs.filter((j) => active.includes(j.state)).length < 4,
            "Queue unavailable",
        );
        const r: Run = {
            id: randomUUID(),
            actor,
            key: body.key,
            parent: body.parent,
            created: Date.now(),
            started: 0,
            ended: 0,
            state: "queued",
            revision,
            manifest,
            selection,
            attempts: [],
            options: opts,
        };
        save(r, "queued");
        jobs.unshift(r);
        audit(actor, "queue " + r.id);
        void pump();
        return r.id;
    }
    function cancel(actor: string, id: string) {
        const r = find(id);
        check(
            (actor === r.actor || actor === "maintainer") &&
                active.includes(r.state),
        );
        if (r.state === "queued") finish(r, "cancelled");
        else if (current) {
            current.cancelled = true;
            r.state = "cancelling";
            save(r, "cancelling");
            if (current.child) stop(current.child);
        }
        audit(actor, "cancel " + id);
    }
    return {
        enqueue,
        cancel,
        find,
        events,
        listeners,
        prefs,
        snapshot: () => ({
            jobs: jobs.slice(0, 100).map(({ key, ...r }) => ({
                ...r,
                evidencePresent: existsSync(join(evidence, r.id)),
            })),
            hold: !!get("hold"),
            settings: prefs(),
            audit: db
                .prepare("SELECT * FROM audit ORDER BY rowid DESC LIMIT 10")
                .all(),
        }),
        configure: (v: Options) => {
            set("options", options(v));
            audit("maintainer", "settings " + JSON.stringify(v));
        },
        release: () => {
            check(!current && get("hold"));
            set("hold", false);
            audit("maintainer", "store reset confirmed");
            void pump();
        },
        close: async () => {
            closing = true;
            clearInterval(cleaner);
            if (current) {
                current.cancelled = true;
                if (current.child) stop(current.child);
            }
            while (current)
                await new Promise((resolve) => setTimeout(resolve, 50));
            db.close();
        },
    };
}
