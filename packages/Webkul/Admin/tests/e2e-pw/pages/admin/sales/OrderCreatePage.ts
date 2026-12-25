import { expect, type Locator, type Page } from "@playwright/test";
import { postSimultaneously } from "@shared/simultaneous-posts";
import { BasePage } from "../../BasePage";

export class OrderCreatePage extends BasePage {
    /** Bind the order editor to this session. */
    constructor(page: Page) {
        super(page);
    }

    /** Open a cart for the selected customer. */
    async startOrderForCustomer(email: string): Promise<void> {
        await this.visit("admin/sales/orders");
        await this.waitForVueMount();
        await this.createOrderButton.click();
        await this.customerSearchInput.fill(email);
        await this.customerSearchInput.press("Enter");
        await this.customerResult(email).click();

        await expect(this.page).toHaveURL(/sales\/orders\/create\/\d+/);
        await this.waitForVueMount();
    }

    /** Add the matching product to the cart. */
    async addProduct(productName: string, quantity = 1): Promise<void> {
        await this.addProductButton.click();
        await this.productSearchInput.fill(productName);

        const result = this.productResult(productName);

        await expect(result).toHaveCount(1);

        if (quantity !== 1) {
            await result.locator('input[name="qty"]').fill(String(quantity));
        }

        await result
            .locator("form")
            .getByRole("button", { name: "Add to Cart" })
            .click();

        await expect(
            this.page.getByText("Product added to cart successfully"),
        ).toBeVisible();
    }

    /** Choose the saved billing address. */
    async useSavedBillingAddress(): Promise<void> {
        await expect(this.billingAddressOptions).toHaveCount(1);

        const addressId =
            await this.billingAddressOptions.getAttribute("value");

        if (!addressId) {
            throw new Error("The saved billing address has no id to select");
        }

        await this.billingAddressLabel(addressId)
            .filter({ hasText: /\S/ })
            .click();

        await expect(this.billingAddressOptions).toBeChecked();

        await this.advanceCart(this.proceedButton);
    }

    /** Wait for each selected method to refresh the cart. */
    async chooseFreeShippingAndMoneyTransfer(): Promise<void> {
        await this.advanceCart(this.shippingMethodOption("free_free"));
        await this.advanceCart(this.paymentMethodOption("moneytransfer"));
    }

    /** Place the order and read its reference. */
    async placeOrder(): Promise<string> {
        await this.placeOrderButton.click();

        return this.readOrderId();
    }

    /** Verify concurrent submissions create one order. */
    async placeOrderTwiceAtOnce(): Promise<string> {
        await expect(this.placeOrderButton).toBeVisible();
        await this.waitForBackgroundRequestsToSettle();

        const cartId = new URL(this.page.url()).pathname.split("/").pop();

        const responses = await this.page.evaluate(postSimultaneously, {
            path: `admin/sales/orders/create/${cartId}`,
            times: 2,
        });

        const placed = responses.filter((response) => response.status === 200);

        expect(
            responses.map((response) => response.status).sort(),
            "one submission places the order and the other finds the cart already ordered",
        ).toEqual([200, 404]);

        await this.page.goto(placed[0].body.data.redirect_url);
        await this.waitForVueMount();

        return this.readOrderId();
    }

    /** Create a physical order for an existing customer. */
    async placeOrderForCustomer(
        email: string,
        productName: string,
    ): Promise<string> {
        await this.startOrderForCustomer(email);
        await this.addProduct(productName);
        await this.useSavedBillingAddress();
        await this.chooseFreeShippingAndMoneyTransfer();

        return this.placeOrder();
    }

    /** Complete the reopened cart. */
    async completeReorder(): Promise<string> {
        await expect(this.page).toHaveURL(/sales\/orders\/create\/\d+/);
        await this.waitForVueMount();
        await this.useSavedBillingAddress();
        await this.chooseFreeShippingAndMoneyTransfer();

        return this.placeOrder();
    }

    /** Locate the order creation action. */
    private get createOrderButton() {
        return this.page.getByRole("button", { name: "Create Order" });
    }

    /** Locate customer search. */
    private get customerSearchInput() {
        return this.page.getByPlaceholder("Search by email or name");
    }

    /** Locate the product picker. */
    private get addProductButton() {
        return this.page.getByRole("button", { name: "Add Product" });
    }

    /** Locate product search. */
    private get productSearchInput() {
        return this.page.getByPlaceholder("Search by name");
    }

    /** Find saved billing addresses. */
    private get billingAddressOptions() {
        return this.page.locator('input[name="billing.id"]');
    }

    /** Locate the address confirmation action. */
    private get proceedButton() {
        return this.page.getByRole("button", { name: "Proceed" });
    }

    /** Locate the final submission action. */
    private get placeOrderButton() {
        return this.page.getByRole("button", { name: "Place Order" });
    }

    /** Find the order reference heading. */
    private get orderHeading() {
        return this.page
            .locator("p")
            .filter({ hasText: /^\s*Order #\s*\d+\s*$/ });
    }

    /** Match the requested customer email. */
    private customerResult(email: string) {
        return this.page.locator(`div:has(> p:text-is("${email}"))`);
    }

    /** Match the exact product name. */
    private productResult(productName: string) {
        return this.page.locator("div.flex.justify-between").filter({
            has: this.page.locator("p", {
                hasText: new RegExp(
                    `^\\s*${productName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`,
                ),
            }),
        });
    }

    /** Find the specified address label. */
    private billingAddressLabel(addressId: string) {
        return this.page.locator(
            `label[for="billing_address_id_${addressId}"]`,
        );
    }

    /** Find a shipping method by code. */
    private shippingMethodOption(method: string) {
        return this.page
            .locator(`label[for="${method}"]`)
            .filter({ hasText: /\S/ });
    }

    /** Find a payment method by code. */
    private paymentMethodOption(method: string) {
        return this.page
            .locator(`label[for="${method}"]`)
            .filter({ hasText: /\S/ });
    }

    /** Read the reference from the order detail page. */
    private async readOrderId(): Promise<string> {
        await expect(this.page).toHaveURL(/sales\/orders\/view\/\d+/);

        const heading = await this.orderHeading.innerText();

        return heading.replace(/[^\d]/g, "");
    }

    /** Finish the current cart refresh before the next step can remove the cart. */
    private async advanceCart(option: Locator): Promise<void> {
        const cartId = new URL(this.page.url()).pathname.split("/").pop();
        const [refresh] = await Promise.all([
            this.page.waitForResponse(
                (response) =>
                    response.request().method() === "GET" &&
                    new URL(response.url()).pathname ===
                        `/admin/sales/cart/${cartId}`,
            ),
            option.click(),
        ]);

        expect(refresh.ok()).toBe(true);
        await refresh.finished();
    }
}
