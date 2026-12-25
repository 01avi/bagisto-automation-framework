import { defineConfig } from "@playwright/test";
import config from "./playwright.config";
import { env } from "./utils/env";

if (env.baseUrl !== "http://127.0.0.1:8011" || env.name !== "local") {
    throw new Error(
        "Quality checks require the two disposable local channels on ports 8011 and 8010.",
    );
}

export default defineConfig({
    ...config,
    testDir: "./quality",
    use: { ...config.use, video: "off" },
    retries: 0,
    updateSnapshots: "none",
    snapshotPathTemplate: "{testDir}/baselines/{platform}/{arg}{ext}",
    reporter: [
        ...(config.reporter as [string, object][]),
        ["./quality/reporter.ts"],
    ],
    projects: [
        {
            name: "chromium",
            testIgnore: /firefox\.spec\.ts$/,
            use: { browserName: "chromium" },
        },
        {
            name: "firefox",
            testMatch: /firefox\.spec\.ts$/,
            use: { browserName: "firefox" },
        },
    ],
});
