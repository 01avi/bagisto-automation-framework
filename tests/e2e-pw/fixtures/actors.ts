import type {
    Browser,
    BrowserContext,
    Page,
    expect,
    test,
} from "@runner-types";
import { AdminState } from "../auth/admin-state.ts";
import { ShopJson } from "../clients/shop-json.ts";
import { fillTinymce } from "../components/editor.ts";
import { createFactory } from "../factories/product.ts";
import { ResourceLedger } from "./resource-ledger.ts";

export interface EditorPage extends Page {
    fillInTinymce: (selector: string, content: string) => Promise<void>;
}

interface Fixtures {
    adminPage: EditorPage;
    shopPage: EditorPage;
    shopJson: ShopJson;
    factory: ReturnType<typeof createFactory>;
    resources: ResourceLedger;
}

interface Options {
    login: (page: Page) => Promise<unknown>;
    baseUrl: string;
    adminEmail: string;
    resetGrids: boolean;
}

type State = Awaited<ReturnType<BrowserContext["storageState"]>>;

/** Keep each actor in a fresh context even if login, setup or the test fails. */
export async function withPage(
    browser: Browser,
    use: (page: Page) => Promise<void>,
    state?: State,
    resetGrids = false,
): Promise<void> {
    const context = await browser.newContext({ storageState: state });

    try {
        if (resetGrids) {
            await context.addInitScript(() => {
                window.localStorage.removeItem("datagrids");
            });
        }

        await use(await context.newPage());
    } finally {
        await context.close();
    }
}

/** Verify restored sessions on the trusted dashboard and refresh once on logout. */
async function authenticate(
    page: Page,
    options: Options,
    session: AdminState,
    key: string,
    restored: boolean,
) {
    const dashboard = options.baseUrl + "/admin/dashboard";

    if (restored) {
        const response = await page.goto("admin/dashboard");

        if (page.url() === dashboard && response?.ok()) {
            return;
        }

        session.clear();

        if (page.url() !== options.baseUrl + "/admin/login") {
            throw new Error("Unable to verify the Admin session");
        }
    }

    await options.login(page);

    if (page.url() !== dashboard) {
        throw new Error("Unexpected Admin destination");
    }

    session.save(key, await page.context().storageState());
}

/** Open one Admin context using only the current worker's scoped snapshot. */
export async function withAdminPage(
    browser: Browser,
    session: AdminState,
    options: Options,
    use: (page: Page) => Promise<void>,
): Promise<void> {
    const key = JSON.stringify([options.baseUrl, "admin", options.adminEmail]);
    const state = session.read(key);

    await withPage(
        browser,
        async (page) => {
            await authenticate(page, options, session, key, !!state);
            await use(page);
        },
        state,
        options.resetGrids,
    );
}

/** Register shared fixtures against the owning package's Playwright runtime. */
export function createActors(
    base: typeof test,
    assertion: typeof expect,
    options: Options,
) {
    const withTinymce = (page: Page): EditorPage =>
        Object.assign(page, {
            fillInTinymce: (selector: string, content: string) =>
                fillTinymce(page, selector, content, assertion),
        });

    const actors = base.extend<Fixtures, { adminState: AdminState }>({
        adminState: [
            async ({}, use) => {
                const session = new AdminState();

                try {
                    await use(session);
                } finally {
                    session.clear();
                }
            },
            { scope: "worker" },
        ],

        adminPage: async ({ browser, adminState }, use) => {
            await withAdminPage(browser, adminState, options, (page) =>
                use(withTinymce(page)),
            );
        },

        shopPage: async ({ browser }, use) => {
            await withPage(browser, (page) => use(withTinymce(page)));
        },

        shopJson: async ({ shopPage }, use) => {
            await use(new ShopJson(shopPage.request));
        },

        factory: async ({}, use, info) => {
            await use(
                createFactory({
                    run: info.config.metadata.run,
                    shard: info.config.shard?.current ?? 1,
                    worker: info.workerIndex,
                    testId: info.testId,
                    repeat: info.repeatEachIndex,
                    attempt: info.retry,
                }),
            );
        },

        resources: async ({ adminPage: _adminPage }, use) => {
            const ledger = new ResourceLedger();

            try {
                await use(ledger);
            } finally {
                await ledger.cleanup();
            }
        },
    });

    return { test: actors, withTinymce };
}
