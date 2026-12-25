import { defineConfig } from "@playwright/test";
import config from "./playwright.config";
import { env } from "./utils/env";

if (!["http://127.0.0.1:8010", "http://127.0.0.1:8011"].includes(env.baseUrl)) {
    throw new Error(
        "The lifecycle pilot requires a dedicated disposable store on port 8010 or 8011.",
    );
}

export default defineConfig(config, { testDir: "./pilots" });
