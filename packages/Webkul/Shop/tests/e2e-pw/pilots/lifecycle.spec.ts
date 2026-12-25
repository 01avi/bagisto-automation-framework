import { test, expect } from "../setup";
import { loginAsAdmin, setConfigSwitch } from "../utils/admin";
import { env } from "../utils/env";
import { AuthPage } from "../pages/shop/AuthPage";
import { ProductCreatePage } from "../pages/admin/catalog/products/ProductCreatePage";
import { ProductListPage } from "../pages/admin/catalog/products/ProductListPage";
import { AdminState } from "../../../../../../tests/e2e-pw/auth/admin-state.ts";
import { withAdminPage } from "../../../../../../tests/e2e-pw/fixtures/actors.ts";

test("separates an authenticated buyer from the guest catalog session", async ({
    buyerPage,
    shopPage,
    shopJson,
}) => {
    expect(buyerPage.context()).not.toBe(shopPage.context());
    await new AuthPage(shopPage).expectSignedOut();
    await buyerPage.goto("customer/account/profile");
    await expect(buyerPage).toHaveURL(/customer\/account\/profile/);
    expect((await shopJson.products()).length).toBeGreaterThan(0);
});

test("reuses the Admin snapshot once and refreshes it after expiry", async ({
    browser,
}) => {
    let now = Date.now();
    let logins = 0;
    const state = new AdminState(() => now);
    const options = {
        baseUrl: env.baseUrl,
        adminEmail: env.adminEmail,
        resetGrids: false,
        login: async (page: Parameters<typeof loginAsAdmin>[0]) => {
            logins++;
            await loginAsAdmin(page);
        },
    };
    const visit = () =>
        withAdminPage(browser, state, options, async (page) => {
            await expect(page).toHaveURL(/admin\/dashboard/);
        });

    await visit();
    await visit();
    expect(logins).toBe(1);
    now += 15 * 60 * 1000;
    await visit();
    expect(logins).toBe(2);
});

test("restores the checkout switch and product after setup is interrupted", async ({
    adminPage,
    factory,
    resources,
}) => {
    const path = "admin/configuration/sales/checkout";
    const field = "sales[checkout][shopping_cart][allow_guest_checkout]";
    const read = async () => {
        await adminPage.goto(path);
        return adminPage
            .locator(`input[type="checkbox"][name="${field}"]`)
            .isChecked();
    };
    const original = await read();
    const product = factory.simple();
    const list = new ProductListPage(adminPage);
    const setup = async () => {
        await resources.change(
            read,
            async (value) => {
                await setConfigSwitch(adminPage, path, field, value);
            },
            !original,
        );
        resources.defer(() => list.deleteProduct(product.name));
        await new ProductCreatePage(adminPage).createProduct(product);
        throw new Error("Simulated setup interruption");
    };

    await expect(setup()).rejects.toThrow("Simulated setup interruption");
    await resources.cleanup();
    expect(await read()).toBe(original);
});
