import { test, expect } from "../setup";
import { env } from "../utils/env";
import { loginAsAdmin } from "../utils/admin";
import { withAdminPage } from "../../../../../../tests/e2e-pw/fixtures/actors.ts";

test("discards an interrupted Admin context and resets saved grid filters", async ({
    browser,
    adminState,
}) => {
    const initial = browser.contexts().length;
    let logins = 0;
    const options = {
        baseUrl: env.baseUrl,
        adminEmail: env.adminEmail,
        resetGrids: true,
        login: async (page: Parameters<typeof loginAsAdmin>[0]) => {
            logins++;
            await loginAsAdmin(page);
            await page.evaluate(() => localStorage.setItem("datagrids", "{}"));
        },
    };

    await expect(
        withAdminPage(browser, adminState, options, async () => {
            throw new Error("Interrupted after login");
        }),
    ).rejects.toThrow("Interrupted after login");
    expect(browser.contexts()).toHaveLength(initial);

    await withAdminPage(browser, adminState, options, async (page) => {
        await expect(page).toHaveURL(/admin\/dashboard/);
        expect(
            await page.evaluate(() => localStorage.getItem("datagrids")),
        ).toBeNull();
    });
    expect(logins).toBe(1);
    expect(browser.contexts()).toHaveLength(initial);
});
