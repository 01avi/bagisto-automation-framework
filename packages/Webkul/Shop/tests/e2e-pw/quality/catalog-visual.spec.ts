import { expect, test } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { matrix } from "../../../../../../tests/e2e-pw/config/matrix";
import { catalog } from "./catalog";

/** Require the same Windows fonts as the candidate captures. */
function verifyFonts() {
    const hashes = {
        "arial.ttf":
            "b3658eadae55e682b5f69eb64c439c1ecc8f196c0bb8d4756d145d13bc86476a",
        "arialbd.ttf":
            "e8f4e3baf6cc35fed6fcce3a540e8b39e8f6cda1d22a28f2ec8f526fef7a43f5",
    };
    for (const [font, digest] of Object.entries(hashes)) {
        const path = join(process.env.WINDIR!, "Fonts", font);
        expect(
            createHash("sha256").update(readFileSync(path)).digest("hex"),
            font,
        ).toBe(digest);
    }
}

for (const row of matrix.filter(
    (sample) => sample.browser === "chromium" && sample.currency === "USD",
)) {
    test(`catalog card ${row.locale} ${row.viewport} @visual`, async ({
        page,
        browser,
    }) => {
        test.skip(
            process.platform !== "win32",
            "Only Windows Chromium has review candidates",
        );
        verifyFonts();
        expect(browser.version()).toBe("147.0.7727.15");
        await page.clock.setFixedTime(new Date("2026-01-15T12:00:00Z"));
        const { card } = await catalog(page, row);
        await page.addStyleTag({
            content:
                "#main .group p, #main .group .price, #main .group .final-price { font-family: Arial !important; }",
        });
        await card.scrollIntoViewIfNeeded();
        await page.mouse.move(0, 0);
        await card
            .locator("img")
            .first()
            .evaluate(async (image) => {
                await (image as HTMLImageElement).decode();
                await document.fonts.ready;
            });
        await expect(card).toHaveScreenshot(
            `catalog-${row.locale}-${row.viewport}.png`,
            {
                animations: "disabled",
                caret: "hide",
                scale: "css",
                maxDiffPixels: 0,
            },
        );
    });
}
