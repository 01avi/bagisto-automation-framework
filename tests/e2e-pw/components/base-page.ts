import type { Page } from "@runner-types";

export abstract class BasePage {
    /** Bind navigation to this actor. */
    constructor(protected readonly page: Page) {}

    /** Resolve application paths relative to the configured base URL. */
    protected async visit(urlPath: string = ""): Promise<void> {
        const normalized = urlPath.replace(/^\/+/, "");

        await this.page.goto(normalized);
    }

    /** Wait for the Vue application to mount. */
    protected async waitForVueMount(): Promise<void> {
        await this.page.waitForFunction(() =>
            Boolean((document.getElementById("app") as any)?.__vue_app__),
        );
    }

    /** Preserve the existing idle wait for callers that depend on it. */
    protected async waitForBackgroundRequestsToSettle(): Promise<void> {
        await this.page.waitForLoadState("networkidle");
    }
}
