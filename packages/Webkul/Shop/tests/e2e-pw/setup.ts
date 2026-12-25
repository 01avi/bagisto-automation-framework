import { test as base, expect } from "@playwright/test";
import {
    createActors,
    withPage,
    type EditorPage,
} from "../../../../../tests/e2e-pw/fixtures/actors.ts";
import { loginAsAdmin } from "./utils/admin";
import { buildCustomerCredentials, register, login } from "./utils/customer";
import { env } from "./utils/env";

export type AdminPage = EditorPage;
export type ShopPage = EditorPage;

const actors = createActors(base, expect, {
    login: loginAsAdmin,
    baseUrl: env.baseUrl,
    adminEmail: env.adminEmail,
    resetGrids: false,
});

export const withTinymce = actors.withTinymce;
export { expect };

export const test = actors.test.extend<{ buyerPage: ShopPage }>({
    shopPage: async ({ shopPage }, use, info) => {
        if (info.project.metadata.narrowShop) {
            await shopPage.setViewportSize({ width: 390, height: 844 });
        }
        await use(shopPage);
    },
    buyerPage: async ({ browser, factory }, use) => {
        await withPage(browser, async (page) => {
            const buyer = {
                ...buildCustomerCredentials(),
                email: factory.buyerEmail(),
            };
            await register(page, buyer);
            await login(page, buyer);
            await use(withTinymce(page));
        });
    },
});
