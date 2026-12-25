import { expect, test, type Page } from "@playwright/test";
import {
    matrix,
    type Sample,
} from "../../../../../../tests/e2e-pw/config/matrix";

/** Keep the two fixture origins reachable without loading remote fonts or analytics. */
export async function isolate(page: Page) {
    await page.route("**/*", (route) => {
        const origin = new URL(route.request().url()).origin;
        return matrix.some((row) => row.origin === origin)
            ? route.continue()
            : route.abort();
    });
}

/** Verify the channel marker, locale direction, localized SKU and converted display price. */
export async function catalog(page: Page, row: Sample) {
    const rtl = row.locale === "ar";
    const name = rtl
        ? "قلاية هوائية رقمية"
        : "Digital Air Fryer with Touch Controls – 4.5L";
    const query = rtl ? "قلاية" : "Digital Air Fryer";
    const params = new URLSearchParams({
        query,
        locale: row.locale,
        currency: row.currency,
    });
    await isolate(page);
    await page.setViewportSize(
        row.viewport === "mobile"
            ? { width: 390, height: 844 }
            : { width: 1440, height: 960 },
    );
    const [response] = await Promise.all([
        page.waitForResponse((response) => {
            const url = new URL(response.url());
            return (
                url.origin === row.origin &&
                url.pathname === "/api/products" &&
                url.searchParams.get("query") === query
            );
        }),
        page.goto(row.origin + "/search?" + params),
    ]);
    expect(response.ok()).toBe(true);
    const { data } = await response.json();
    expect(data).toHaveLength(1);
    expect(data[0].sku).toBe("el-air-fryer");
    expect(data[0].name).toBe(name);
    const html = page.locator("html");
    await expect(html).toHaveAttribute("lang", row.locale);
    await expect(html).toHaveAttribute("dir", rtl ? "rtl" : "ltr");
    await expect(html).toHaveCSS("direction", rtl ? "rtl" : "ltr");
    const logo = row.channel === "default" ? "QA Default" : "QA Outlet";
    await expect(
        page.locator(`header img[alt="${logo}"]:visible`).first(),
    ).toBeVisible();
    const link = page.getByRole("link", { name, exact: true });
    const card = page.locator("#main div.group").filter({ has: link });
    await expect(card).toHaveCount(1);
    await expect(card).toBeVisible();
    const price = row.currency === "EUR" ? "112.58" : "122.50";
    await expect(card).toContainText(price);
    await expect(card).toContainText(row.currency === "EUR" ? "€" : "$");
    const bounds = await card.boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(
        page.viewportSize()!.width + 1,
    );
    expect(Number.isSafeInteger(data[0].id)).toBe(true);
    return { card, productId: data[0].id as number };
}

/** Keep the matrix read-only and allocate a fresh browser context per sample. */
export function catalogCases(browser: Sample["browser"]) {
    for (const row of matrix.filter((sample) => sample.browser === browser)) {
        test(`${row.channel} ${row.locale} ${row.currency} ${row.viewport} @matrix`, async ({
            page,
            browserName,
        }) => {
            expect(browserName).toBe(row.browser);
            await catalog(page, row);
        });
    }
}
