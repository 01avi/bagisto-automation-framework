import { defineConfig } from "@playwright/test";
import config from "./playwright.config";
import { env } from "./utils/env";

if (!["http://127.0.0.1:8010", "http://127.0.0.1:8011"].includes(env.baseUrl)) {
    throw new Error("Use a disposable local checkout store.");
}

export default defineConfig({
    ...config,
    testMatch: /(?:simple|virtual|booking-default)-checkout\.spec\.ts$/,
    grep: /should place an order with free shipping and money transfer for a signed in customer|should place an order without a shipping step and charge only the product price|should allow customer to complete checkout for one booking for many days/,
    projects: [
        {
            name: "chromium-mobile",
            use: { browserName: "chromium" },
            metadata: { ...config.metadata, narrowShop: true },
        },
        { name: "firefox", use: { browserName: "firefox" } },
        { name: "webkit", use: { browserName: "webkit" } },
    ],
});
