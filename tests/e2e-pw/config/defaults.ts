import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { FoundationError } from "../core/errors.ts";
import type { Suite, readProfile } from "./profiles.ts";

/** Keep output isolation independent of user-supplied paths and CI identifiers. */
export function suiteDefaults(
    suite: Suite,
    profile: ReturnType<typeof readProfile>,
) {
    if (
        process.env.PLAYWRIGHT_HTML_OUTPUT_DIR
        || process.env.PLAYWRIGHT_HTML_REPORT
    ) {
        throw new FoundationError("report");
    }

    process.env.TZ = profile.timezone;

    const run =
        process.env.TEST_WORKER_INDEX === undefined
            ? `${Date.now()}-${randomUUID()}`
            : process.env.BAGISTO_E2E_RUN_ID;

    if (!run || !/^\d{13}-[a-f0-9-]{36}$/.test(run)) {
        throw new FoundationError("report");
    }

    const timeout = { Admin: 60, Shop: 240, Installer: 300 }[suite];
    const reporter: [["list"], ["html", { outputFolder: string }]] = [
        ["list"],
        ["html", { outputFolder: `./playwright-report/${run}` }],
    ];

    return {
        testDir: "./tests",
        timeout: timeout * 1000,
        ...(suite === "Shop" ? { globalTimeout: 2 * 60 * 60 * 1000 } : {}),
        expect: { timeout: 30 * 1000 },
        outputDir: `./test-results/${run}`,
        fullyParallel: false,
        workers: 1,
        forbidOnly: !!process.env.CI,
        retries: 0,
        reportSlowTests: null,
        reporter,
        globalSetup: fileURLToPath(new URL("./preflight.ts", import.meta.url)),
        metadata: { suite, run },
        use: {
            baseURL: `${profile.baseUrl}/`,
            timezoneId: profile.timezone,
            headless: !profile.headed,
            screenshot: { mode: "only-on-failure" as const, fullPage: true },
            video: "retain-on-failure" as const,
            trace: "retain-on-failure" as const,
            ...(suite === "Installer"
                ? {}
                : { actionTimeout: 30 * 1000, navigationTimeout: 30 * 1000 }),
        },
    };
}
