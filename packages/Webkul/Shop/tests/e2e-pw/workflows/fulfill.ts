import { expect, type Page } from "@playwright/test";
import { AdminOrderPage } from "../pages/admin/sales/AdminOrderPage";
import { ProductEditPage } from "../pages/admin/catalog/products/ProductEditPage";
import { OrderPage } from "../pages/shop/OrderPage";
import { RmaCreatePage } from "../pages/shop/RmaCreatePage";
import { RmaRequestPage } from "../pages/shop/RmaRequestPage";

/** Ship the single invoiced item from the default inventory source. */
async function ship(page: Page, tracking: string) {
    await page
        .locator("div.transparent-button")
        .filter({ hasText: /^\s*Ship\s*$/ })
        .click();
    await page
        .locator('input[name="shipment[carrier_title]"]')
        .fill("QA Carrier");
    await page.locator('input[name="shipment[track_number]"]').fill(tracking);
    await page
        .locator('select[name="shipment[source]"]')
        .selectOption({ label: "Default" });
    const line = page.locator('input[name^="shipment[items]"]:enabled');
    await expect(line).toHaveCount(1);
    await line.fill("1");
    await page.getByRole("button", { name: "Create Shipment" }).click();
    await expect(page.getByText("Shipment created successfully")).toBeVisible();
}

/** Check physical stock independently of storefront reservation availability. */
async function stock(admin: Page, name: string, quantity: number) {
    await new ProductEditPage(admin).openProduct(name);
    await expect(admin.locator('input[name^="inventories["]')).toHaveValue(
        String(quantity),
    );
}

/** Follow one order through offline invoicing, shipment, a return request and a manual refund. */
export async function fulfill(
    admin: Page,
    buyer: Page,
    id: string,
    total: string,
    name: string,
) {
    const orders = new AdminOrderPage(admin);
    const history = new OrderPage(buyer);
    await orders.expectStatus(id, "Pending");
    await expect(
        admin.getByText("Grand Total - " + total, { exact: true }),
    ).toBeVisible();
    await orders.createInvoice(id);
    await stock(admin, name, 1);
    await orders.expectStatus(id, "Processing");
    await ship(admin, "QA-" + id);
    await stock(admin, name, 0);
    await history.expectOrderListed(id, "Completed", total);
    await new RmaCreatePage(buyer).requestReturn(id);
    const returns = new RmaRequestPage(buyer);
    await returns.expectRequestListed(id, "Pending Review");
    await returns.expectDetailPageServesTheRequest(id, name, "Pending Review");
    await orders.refundAllItems(id);
    await orders.expectStatus(id, "Closed");
    await history.expectOrderListed(id, "Closed", total);
    await stock(admin, name, 1);
}
