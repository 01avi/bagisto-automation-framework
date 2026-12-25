import { fork } from "node:child_process";
import { once } from "node:events";
import { join, resolve } from "node:path";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import { defaults } from "../contracts/run.ts";

const live = process.argv.includes("--pilot");
const profile = mkdtempSync(join(tmpdir(), "studio-rehearsal-"));
const base = "http://127.0.0.1:4178/api/";
const marker = randomUUID();
const result = {
    started: new Date().toISOString(),
    node: process.version,
    live,
    inventory: {},
    samples: [],
};
console.log("Private rehearsal directory", profile);
let cookie = "";
async function request(path, body, status = 200) {
    const res = await fetch(base + path, {
        method: body ? "POST" : "GET",
        headers: {
            cookie,
            origin: base.slice(0, -5),
            "content-type": "application/json",
            "x-studio": "1",
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(30000),
    });
    assert.equal(res.status, status, path);
    const text = await res.text();
    assert.ok(!text.includes(marker));
    if (res.headers.has("set-cookie"))
        cookie = res.headers.get("set-cookie").split(";")[0];
    return JSON.parse(text);
}
async function session(pilot, check) {
    const before = Date.now();
    const child = fork(
        join(import.meta.dirname, "../start.mjs"),
        pilot ? ["--pilot"] : [],
        {
            silent: true,
            env: {
                ...process.env,
                STUDIO_TEST_MARKER: marker,
                USERPROFILE: profile,
                HOME: profile,
            },
        },
    );
    child.stderr.resume();
    try {
        const codes = await new Promise((done, fail) => {
            let output = "";
            const timer = setTimeout(
                () => fail(Error("No startup signal")),
                120000,
            );
            child.stdout.on("data", (chunk) => {
                output += chunk;
                const roles = Object.fromEntries(
                    [
                        ...output.matchAll(
                            /(operator|viewer|maintainer) ([a-f0-9]{48})/g,
                        ),
                    ].map((m) => [m[1], m[2]]),
                );
                if (Object.keys(roles).length === 3) {
                    clearTimeout(timer);
                    done(roles);
                }
            });
            child.once("exit", () => {
                clearTimeout(timer);
                fail(Error("Service stopped"));
            });
        });
        await check(codes, Date.now() - before);
    } finally {
        if (child.connected) {
            const done = once(child, "exit");
            child.disconnect();
            await done;
        }
    }
}
let previous;
await session(live, async (codes, startupMs) => {
    result.startupMs = startupMs;
    await request("state", null, 401);
    await request("login", { code: codes.viewer });
    await request("runs", {}, 403);
    await request("settings", defaults, 403);
    const { catalog, manifest, revision } = await request("catalog");
    result.revision = revision;
    result.manifest = manifest;
    for (const owner of ["Admin", "Shop"]) {
        const ids = catalog
            .filter((c) => c.owner === owner)
            .map((c) => c.id.slice(owner.length + 1))
            .sort();
        assert.equal(new Set(ids).size, ids.length);
        if (process.env.STUDIO_BASELINE) {
            const baseline = readFileSync(
                resolve(process.env.STUDIO_BASELINE, owner + "-ids.txt"),
                "utf8",
            )
                .trim()
                .split(/\r?\n/)
                .sort();
            assert.deepEqual(ids, baseline);
        }
        result.inventory[owner] = ids.length;
    }
    result.baselineCompared = !!process.env.STUDIO_BASELINE;
    const state = await request("state");
    assert.equal(state.jobs.length, 0);
    assert.equal(state.store.ready, live);
    previous = codes.operator;
    await request("login", { code: previous });
    await request("settings", defaults, 403);
    const selected = catalog.filter(
        (c) =>
            (c.owner === "Admin" &&
                c.file === "auth.spec.ts" &&
                c.line === 7 &&
                c.path.at(-1).startsWith("should sign in with valid")) ||
            (c.owner === "Shop" &&
                c.file === "contracts/cart.spec.ts" &&
                c.path.at(-1).startsWith("guest cart rejects zero quantity")),
    );
    assert.equal(selected.length, 2);
    assert.equal(new Set(selected.map((c) => c.owner)).size, 2);
    const body = {
        ids: selected.map((c) => c.id),
        environment: "pilot-8011",
        manifest,
        options: defaults,
        parent: "",
        browser: "chromium",
    };
    await request(
        "runs",
        { ...body, environment: "production", key: randomUUID() },
        400,
    );
    if (!live) {
        await request("runs", { ...body, key: randomUUID() }, 400);
        return;
    }
    for (let i = 0; i < 3; i++) {
        const data = { ...body, key: randomUUID() };
        const id = await request("runs", data);
        assert.equal(await request("runs", data), id);
        let job;
        const deadline = Date.now() + 600000;
        do {
            await wait(1000);
            job = (await request("state")).jobs.find((j) => j.id === id);
        } while (!job.ended && Date.now() < deadline);
        const sample = {
            state: job.state,
            wallMs: job.ended - job.started,
            attempts: job.attempts.map((a) => ({
                owner: a.id.split("-")[0],
                status: a.status,
                ms: a.ms,
                retry: a.retry,
            })),
        };
        result.samples.push(sample);
        console.log(JSON.stringify(sample));
        assert.equal(job.state, "passed");
        assert.equal(job.attempts.length, 2);
        assert.ok(
            job.attempts.every((a) => a.retry === 0 && a.status === "passed"),
        );
    }
});
await session(false, async (codes, ms) => {
    result.restartMs = ms;
    await request("state", null, 401);
    await request("login", { code: previous }, 401);
    await request("login", { code: codes.viewer });
    const snapshot = await request("state");
    assert.equal(snapshot.jobs.length, live ? 3 : 0);
    assert.equal(snapshot.store.ready, false);
    assert.ok(
        snapshot.jobs.every(
            (j) => j.state === "passed" && j.attempts.length === 2,
        ),
    );
    result.rotationVerified = true;
    result.recoveredJobs = snapshot.jobs.length;
});
result.ended = new Date().toISOString();
writeFileSync(join(profile, "summary.json"), JSON.stringify(result, null, 2), {
    mode: 0o600,
});
console.log("Clean startup, rotation and restart passed");
