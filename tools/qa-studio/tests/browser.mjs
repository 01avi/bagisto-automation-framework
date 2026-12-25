import { fork } from "node:child_process";
import { readFileSync } from "node:fs";
import { once } from "node:events";
import { join } from "node:path";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const { chromium } = createRequire(
    new URL("../../../packages/Webkul/Shop/package.json", import.meta.url),
)("playwright");
const child = fork(
    join(import.meta.dirname, "../start.mjs"),
    process.argv.includes("--pilot") ? ["--pilot"] : [],
    { silent: true },
);
child.stderr.pipe(process.stderr);
const browser = await chromium.launch();
const baseURL = "http://127.0.0.1:4178";
const codes = {};
const errors = [];
try {
    await new Promise((resolve, reject) => {
        const timer = setTimeout(
            () => reject(Error("Startup timed out")),
            90000,
        );
        child.stdout.on("data", (chunk) => {
            for (const [, role, code] of String(chunk).matchAll(
                /(operator|viewer|maintainer) ([0-9a-f]{48})/g,
            ))
                codes[role] = code;
            if (Object.keys(codes).length === 3) {
                clearTimeout(timer);
                resolve();
            }
        });
        child.once("exit", () => {
            clearTimeout(timer);
            reject(Error("Startup failed"));
        });
    });
    for (const role of ["viewer", "operator", "maintainer"]) {
        const page = await browser.newPage({
            baseURL,
            viewport: { width: 1440, height: 980 },
        });
        page.setDefaultTimeout(6000);
        page.on("pageerror", (e) => errors.push(e.message));
        const send = (path, data) =>
            page.request.post("/api/" + path, {
                data,
                headers: { origin: baseURL, "X-Studio": "1" },
            });
        assert.equal((await page.request.get("/api/state")).status(), 401);
        await page.goto("/");
        const productName = "Bagisto Automation Framework";
        assert.equal(await page.title(), productName);
        await page.locator(".signin .brand").getByText(productName).waitFor();
        await page.keyboard.press("Tab");
        await page.keyboard.type(codes[role]);
        await page.keyboard.press("Enter");
        await page
            .getByRole("heading", { name: "Overview", exact: true })
            .waitFor();
        await page.locator("aside .brand").getByText(productName).waitFor();
        if (role === "viewer") {
            assert.equal((await send("runs", {})).status(), 403);
            if (process.env.STUDIO_SCREEN)
                await page.screenshot({ path: process.env.STUDIO_SCREEN });
            const nav = page.locator("nav button");
            assert.equal(await nav.count(), 10);
            for (let i = 0; i < 10; i++) {
                const button = nav.nth(i);
                const title = (await button.innerText()).trim();
                await button.focus();
                await page.keyboard.press("Enter");
                await page.locator("h1").filter({ hasText: title }).waitFor();
                if (i === 1) {
                    await page
                        .getByLabel("Search tests")
                        .fill(
                            "should sign in with valid credentials and reach the dashboard",
                        );
                    await page.getByRole("checkbox").first().check();
                    await page.getByText("Review 1 selected").waitFor();
                }
                if (i === 2)
                    assert.equal(
                        await page.getByText("Start run · 1 case").isDisabled(),
                        true,
                    );
                if (i === 3 && (await page.locator(".terminal").count()))
                    await page.locator(".terminal div").first().waitFor();
                if (process.env.AXE_CORE_PATH) {
                    await page.evaluate(
                        readFileSync(process.env.AXE_CORE_PATH, "utf8"),
                    );
                    for (const mode of ["dark", "light"]) {
                        if (mode === "light")
                            await page.getByLabel("Change theme").click();
                        const issues = await page.evaluate(async () =>
                            (
                                await window.axe.run({
                                    runOnly: ["wcag2a", "wcag2aa", "wcag21aa"],
                                })
                            ).violations.map((x) => [
                                x.id,
                                x.nodes.length,
                                x.nodes[0].target,
                            ]),
                        );
                        if (issues.length) errors.push([title, mode, issues]);
                        if (mode === "light")
                            await page.getByLabel("Change theme").click();
                    }
                }
                await page.setViewportSize({ width: 390, height: 844 });
                assert.ok(
                    await page.evaluate(
                        () => document.documentElement.scrollWidth <= 390,
                    ),
                    title,
                );
                await page.setViewportSize({ width: 1440, height: 980 });
            }
            await page.getByLabel("Change theme").click();
            await page.locator(".light").waitFor();
            console.log(
                "Ten views, keyboard, selection, theme and mobile widths verified",
            );
        } else {
            assert.equal(
                (await send("runs", { command: "invalid" })).status(),
                400,
            );
            const state = await (await page.request.get("/api/state")).json();
            const cart = process.argv.includes("--exercise-shop");
            if (
                role === "operator" &&
                (cart || process.argv.includes("--exercise"))
            ) {
                assert.ok(state.store.ready);
                await page.getByText("New run").click();
                await page
                    .getByLabel("Search tests")
                    .fill(
                        cart
                            ? "guest cart rejects zero quantity and carries the published SKU"
                            : "should sign in with valid credentials and reach the dashboard",
                    );
                const box = page.getByRole("checkbox");
                assert.equal(await box.count(), 1);
                await box.check();
                await page.getByText("Review 1 selected").click();
                await page.getByText("Start run · 1 case").click();
                await page
                    .locator(".terminal")
                    .getByText(/attempt 1 +passed/)
                    .waitFor({ timeout: 90000 });
                await page
                    .locator("main button")
                    .filter({ hasText: /^Report$/ })
                    .click();
                await page
                    .getByText("Attempt 1 · expected passed")
                    .waitFor({ timeout: 15000 });
                console.log("Pilot selection through report passed");
            }
            assert.equal(
                (await send("settings", state.settings)).status(),
                role === "operator" ? 403 : 200,
            );
            if (state.jobs.length) {
                const replay = await page.evaluate(async (id) => {
                    const read = async (after) => {
                        const res = await fetch(
                            "/api/events/" + id + "?after=0",
                            { headers: { "Last-Event-ID": String(after) } },
                        );
                        const reader = res.body.getReader();
                        const { value } = await reader.read();
                        await reader.cancel();
                        return Number(
                            new TextDecoder()
                                .decode(value)
                                .match(/id: (\d+)/)?.[1],
                        );
                    };
                    const a = await read(0);
                    return [a, await read(a)];
                }, state.jobs[0].id);
                assert.ok(replay[1] > replay[0]);
            }
        }
        await page.getByText("Sign out").click();
        await page.getByText("Open your workspace").waitFor();
        await page.close();
    }
    assert.deepEqual(errors, []);
    console.log("Role and session checks passed");
} finally {
    await browser.close();
    if (child.connected) {
        const done = once(child, "exit");
        child.disconnect();
        await done;
    }
}
