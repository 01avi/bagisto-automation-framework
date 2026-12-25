import { defineConfig, devices } from "@playwright/test";
import { suiteDefaults } from "../../../../../tests/e2e-pw/config/defaults.ts";
import { env } from "./utils/env";

export default defineConfig({
    ...suiteDefaults("Admin", env),
    tag: "@regression",
    projects: [
        {
            name: "chromium",
            use: { ...devices["Desktop Chrome"] },
        },
    ],
});
