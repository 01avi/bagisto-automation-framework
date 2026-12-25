import { expect, type Locator, type Page } from "@playwright/test";
import { BasePage } from "../../../BasePage";
import { escapeRegExp } from "@shared/regex";

export class ProductListPage extends BasePage {
    /** Bind the Admin product grid to the current page. */
    constructor(page: Page) {
        super(page);
    }

    /** Open the seeded catalog and wait for grid rows. */
    async open(): Promise<void> {
        await this.visit("admin/catalog/products");

        await expect(this.createProductButton).toBeVisible();
        await expect
            .poll(async () => (await this.gridRows.count()) > 0)
            .toBe(true);
    }

    /** Read the filtered response before Vue renders the matching rows. */
    async searchFor(name: string): Promise<boolean> {
        await this.searchInput.fill(name);

        const [response] = await Promise.all([
            this.page.waitForResponse(
                (response) =>
                    response.request().method() === "GET" &&
                    new URL(response.url()).pathname.endsWith(
                        "/catalog/products",
                    ) &&
                    decodeURIComponent(response.url())
                        .replace(/\+/g, " ")
                        .includes(name),
            ),
            this.searchInput.press("Enter"),
        ]);

        if (!response.ok()) {
            throw new Error(
                `Product search returned HTTP ${response.status()}`,
            );
        }

        const { records } = await response.json();
        if (!Array.isArray(records)) {
            throw new Error("Product search did not return grid records");
        }

        return records.some((record) => record.name === name);
    }

    /** Require and remove one named product. */
    async deleteProduct(name: string): Promise<void> {
        await this.open();
        await this.searchFor(name);
        await this.deleteSelectedProduct(name);
    }

    /** Remove owned matches and report each cleanup failure. */
    async deleteProductsIfPresent(names: string[]): Promise<void> {
        const failures: string[] = [];

        for (const name of names) {
            try {
                await this.open();
                if (await this.searchFor(name)) {
                    await this.deleteSelectedProduct(name);
                }
            } catch (error) {
                failures.push(`${name}: ${error}`);
            }
        }

        if (failures.length) {
            throw new Error(`Cleanup failed for:\n${failures.join("\n")}`);
        }
    }

    /** Check the exact product row after filtering. */
    async expectProductListed(name: string): Promise<void> {
        await this.open();
        await this.searchFor(name);

        await expect(this.row(name)).toHaveCount(1);
    }

    /** Wait for a single exact match before confirming deletion. */
    private async deleteSelectedProduct(name: string): Promise<void> {
        await expect(this.row(name)).toHaveCount(1);

        await this.rowSelectToggle(name).click();
        await this.selectActionButton.click();
        await this.deleteAction.click();
        await this.agreeButton.click();

        await expect(
            this.page.getByText("Selected Products Deleted Successfully"),
        ).toBeVisible();
    }

    /** Locate the active grid search field. */
    private get searchInput() {
        return this.page.locator('input[name="search"]:visible');
    }

    /** Identify the product grid page. */
    private get createProductButton() {
        return this.page.getByRole("button", { name: "Create Product" });
    }

    /** Exclude headers and loading placeholders. */
    private get gridRows() {
        return this.page.locator(
            "div.row:not(.datagrid-head):not(:has(.shimmer))",
        );
    }

    /** Locate the bulk action menu. */
    private get selectActionButton() {
        return this.page.getByRole("button", { name: "Select Action" });
    }

    /** Locate the exact delete action. */
    private get deleteAction() {
        return this.page.getByRole("link", { name: "Delete", exact: true });
    }

    /** Locate the confirmation action. */
    private get agreeButton() {
        return this.page.getByRole("button", { name: "Agree", exact: true });
    }

    /** Match the entire escaped product name. */
    private row(name: string): Locator {
        return this.gridRows.filter({
            has: this.page.locator("p", {
                hasText: new RegExp(`^\\s*${escapeRegExp(name)}\\s*$`),
            }),
        });
    }

    /** Select only the named row. */
    private rowSelectToggle(name: string): Locator {
        return this.row(name)
            .locator('label[for^="mass_action_select_record_"]')
            .filter({ visible: true });
    }
}
