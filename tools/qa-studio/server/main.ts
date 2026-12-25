import { createServer } from "node:http";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { scheduler, probe, history } from "./runs.ts";
import {
    home,
    revision,
    fingerprint,
    suites,
    discover,
    cleanWork,
    origin,
} from "../worker/runner.ts";
import { defaults, check, fields } from "../contracts/run.ts";
const host = "127.0.0.1:4178";
const web = join(home, "web");
process.umask(0o077);
mkdirSync(home, { recursive: true, mode: 0o700 });
check(existsSync(join(web, "index.html")), "Build the dashboard first");
const sessions = new Map<string, { role: string; until: number }>();
const codes = new Map<string, string>();
const token = () => randomBytes(24).toString("hex");
let attempts = 0;
let ready = false;
const server = createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; style-src 'self' 'unsafe-inline'; form-action 'self'",
    );
    const reply = (data: unknown, status = 200) => {
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify(data));
    };
    try {
        check(
            req.headers.host === host &&
                (!req.headers.origin ||
                    req.headers.origin === "http://" + host),
        );
        if (!ready) return reply("Discovery in progress", 503);
        const path = req.url!;
        const post = req.method === "POST";
        check(post || req.method === "GET");
        if (
            !post &&
            (path === "/" || /^\/assets\/[\w-]+\.(css|js)$/.test(path))
        ) {
            const file = readFileSync(
                join(web, path === "/" ? "index.html" : path),
            );
            res.setHeader(
                "Content-Type",
                path === "/"
                    ? "text/html; charset=utf-8"
                    : path.endsWith("js")
                      ? "text/javascript"
                      : "text/css",
            );
            res.end(file);
            return;
        }
        let body: any = {};
        if (post) {
            check(
                req.headers.origin === "http://" + host &&
                    req.headers["x-studio"] === "1" &&
                    req.headers["content-type"] === "application/json",
            );
            let text = "";
            for await (const part of req) {
                text += part;
                check(text.length <= 32000);
            }
            body = JSON.parse(text);
        }
        const cookie =
            req.headers.cookie
                ?.split("; ")
                .find((value) => value.startsWith("studio="))
                ?.slice(7) || "";
        if (post && path === "/api/login") {
            if (++attempts > 30) return reply("Too many attempts", 429);
            const role = codes.get(body.code);
            if (!role) return reply("Invalid code", 401);
            const id = token();
            sessions.set(id, { role, until: Date.now() + 8 * 3600000 });
            res.setHeader(
                "Set-Cookie",
                "studio=" +
                    id +
                    "; HttpOnly; SameSite=Strict; Path=/api; Max-Age=28800",
            );
            return reply({ role });
        }
        const session = sessions.get(cookie);
        if (!session || session.until < Date.now())
            return reply("Sign in required", 401);
        const { role } = session;
        if (!post) {
            if (path === "/api/catalog")
                return reply({ role, catalog, manifest, revision, origin });
            if (path === "/api/state")
                return reply({ ...queue.snapshot(), ci: history(), store });
            const event = path.match(
                /^\/api\/events\/([a-f0-9-]{36})\?after=(\d+)$/,
            );
            if (event) {
                const id = event[1];
                queue.find(id);
                let cursor = Number(req.headers["last-event-id"] || event[2]);
                check(Number.isSafeInteger(cursor) && cursor >= 0);
                res.writeHead(200, {
                    "Content-Type": "text/event-stream",
                    Connection: "keep-alive",
                });
                res.write("retry: 1500\n\n");
                const send = (e: any) => {
                    if (e.job !== id || e.seq <= cursor) return;
                    if (
                        !sessions.has(cookie) ||
                        Date.now() > session.until ||
                        res.writableLength > 128000
                    ) {
                        res.end();
                        return;
                    }
                    cursor = e.seq;
                    res.write(
                        "id: " +
                            e.seq +
                            "\ndata: " +
                            JSON.stringify(e) +
                            "\n\n",
                    );
                };
                for (const row of queue.events(id, cursor))
                    send({ ...row, job: id });
                queue.listeners.add(send);
                const timer = setInterval(() => {
                    if (!sessions.has(cookie) || Date.now() > session.until)
                        res.end();
                    else res.write(": heartbeat\n\n");
                }, 10000);
                res.on("close", () => {
                    clearInterval(timer);
                    queue.listeners.delete(send);
                });
                return;
            }
        } else {
            if (path === "/api/logout") {
                sessions.delete(cookie);
                return reply(true);
            }
            if (role === "viewer") return reply("Operator required", 403);
            if (path === "/api/probe") {
                store = await probe();
                return reply(store);
            }
            if (path === "/api/runs") {
                check(store.ready, "Store unavailable");
                return reply(queue.enqueue(role, body));
            }
            if (path === "/api/cancel") {
                fields(body, ["id"]);
                queue.cancel(role, body.id);
                return reply(true);
            }
            if (role !== "maintainer") return reply("Maintainer required", 403);
            if (path === "/api/settings") {
                queue.configure(body);
                return reply(true);
            }
            if (path === "/api/release") {
                fields(body, ["confirmed"]);
                check(body.confirmed === true && (await probe()).ready);
                queue.release();
                return reply(true);
            }
        }
        reply("Unknown route", 404);
    } catch {
        if (!res.headersSent)
            reply(
                "Request rejected. Check selection, permissions and store status.",
                400,
            );
        else res.end();
    }
});
server.requestTimeout = 15000;
await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(4178, "127.0.0.1", resolve);
});
const manifest = fingerprint(true);
const catalog = (
    await Promise.all(suites.map((s) => discover(s, defaults)))
).flat();
check(new Set(catalog.map((c) => c.id)).size === catalog.length);
const queue = scheduler(catalog, manifest);
let store = await probe();
ready = true;
console.log(
    "Bagisto Automation Framework · http://" +
        host +
        " · " +
        catalog.length +
        " cases · " +
        (store.ready ? "pilot ready" : "read only"),
);
for (const role of ["viewer", "operator", "maintainer"]) {
    const code = token();
    codes.set(code, role);
    console.log(role + " " + code);
}
setInterval(() => {
    attempts = 0;
    for (const [id, s] of sessions)
        if (Date.now() > s.until) sessions.delete(id);
}, 60000).unref();
async function shutdown() {
    ready = false;
    server.close();
    server.closeAllConnections();
    await queue.close();
    cleanWork();
    process.exit(0);
}
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
process.once("disconnect", shutdown);
