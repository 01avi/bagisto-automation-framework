import { expect, type Page } from "@playwright/test";
import { BasePage } from "../../BasePage";

export class ShipmentDrawer extends BasePage {
    /** Bind the shipment form to the current order. */
    constructor(page: Page) {
        super(page);
    }

    /** Ship exactly one unit and return the suggested quantity for diagnostics. */
    async shipOne(tracking: string): Promise<number> {
        await this.page
            .locator('input[name="shipment[carrier_title]"]')
            .fill("QA Carrier");
        await this.page
            .locator('input[name="shipment[track_number]"]')
            .fill(tracking);
        await this.page
            .locator('select[name="shipment[source]"]')
            .selectOption({ label: "Default" });
        const quantity = this.page.locator(
            'input[name^="shipment[items]"]:enabled',
        );
        await expect(quantity).toHaveCount(1);
        const suggested = Number(await quantity.inputValue());
        await quantity.fill("1");
        await expect(quantity).toHaveValue("1");
        await this.page
            .getByRole("button", { name: "Create Shipment" })
            .click();
        await expect(
            this.page.getByText("Shipment created successfully"),
        ).toBeVisible();

        return suggested;
    }

    /** Verify ordered and shipped totals for the single order line after reopening. */
    async expectProgress(shipped: number): Promise<void> {
        const totals = this.page
            .locator("p")
            .filter({ hasText: "Ordered (2)" });
        await expect(totals).toHaveCount(1);
        await expect(totals).toContainText(`Shipped (${shipped})`);
    }
}
