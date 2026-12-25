import { Page, Response, expect } from "@playwright/test";
import { BasePage } from "../../BasePage";
import { generateEmail } from "../../../utils/faker";
import { postSimultaneously } from "@shared/simultaneous-posts";

export type ShippingMethod = "free" | "flatrate";

export type PaymentMethod = "moneytransfer" | "cashondelivery";

export interface GuestAddress {
    companyName: string;
    firstName: string;
    lastName: string;
    email: string;
    street: string;
    country: string;
    state: string;
    city: string;
    postcode: string;
    phone: string;
}

export function guestAddress(): GuestAddress {
    return {
        companyName: "Webkul",
        firstName: "Demo",
        lastName: "Guest",
        email: generateEmail(),
        street: "North Street",
        country: "IN",
        state: "UP",
        city: "Test City",
        postcode: "123456",
        phone: "2365432789",
    };
}

const SHIPPING_IDS: Record<ShippingMethod, string> = {
    free: "free_free",
    flatrate: "flatrate_flatrate",
};

export class CheckoutHelper extends BasePage {
    /** Bind checkout to one browser session. */
    constructor(page: Page) {
        super(page);
    }

    /** Search for a product and require one matching card. */
    async searchProduct(productName: string) {
        await this.visit("");
        await this.searchInput.fill(productName);
        await this.searchInput.press("Enter");

        await expect(this.productCard(productName)).toHaveCount(1);
    }

    /** Follow the product link and verify the purchase form. */
    async openProduct(productName: string) {
        await this.searchProduct(productName);
        await this.productCard(productName)
            .getByRole("link", { name: productName })
            .click();

        await expect(this.productForm).toBeVisible();
    }

    /** Use the product form when the narrow layout hides card actions. */
    async addSimpleProductToCart(productName: string) {
        if (
            await this.page.evaluate(
                () => matchMedia("(width < 48rem)").matches,
            )
        ) {
            await this.openProduct(productName);
            return this.addOpenProductToCart();
        }

        await this.searchProduct(productName);

        const card = this.productCard(productName);

        await card.hover();
        await card.getByRole("button", { name: "Add To Cart" }).click();

        await expect(this.addCartSuccess).toBeVisible();
    }

    /** Submit the current product form and verify the cart notification. */
    async addOpenProductToCart() {
        await this.addToCartButton.click();

        await expect(this.addCartSuccess).toBeVisible();
    }

    /** Navigate from the basket to one-page checkout. */
    async openCheckout() {
        await this.visit("checkout/cart");
        await this.dismissCookieNoticeIfShown();
        await this.proceedToCheckoutLink.click();

        await expect(this.page).toHaveURL(/checkout\/onepage/);
    }

    /** Confirm a saved billing address and continue. */
    async proceedWithSavedAddress() {
        await this.openCheckout();

        await expect(this.savedBillingAddressOptions.first()).toBeVisible();

        const selected = this.page.locator(
            'input[id^="billing_address_id_"]:checked',
        );

        if (!(await selected.count())) {
            await this.savedBillingAddressOptions.first().click();
        }

        await this.proceedButton.click();
    }

    /** Fill a new billing address and return its submitted values. */
    async fillGuestAddress(
        address: GuestAddress = guestAddress(),
    ): Promise<GuestAddress> {
        await this.page
            .getByRole("textbox", { name: "Company Name" })
            .fill(address.companyName);
        await this.page
            .getByRole("textbox", { name: "First Name" })
            .fill(address.firstName);
        await this.page
            .getByRole("textbox", { name: "Last Name" })
            .fill(address.lastName);
        await this.page
            .locator('input[name="billing\\.email"]')
            .fill(address.email);
        await this.page
            .getByRole("textbox", { name: "Street Address" })
            .fill(address.street);
        await this.page
            .locator('select[name="billing\\.country"]')
            .selectOption(address.country);
        await this.page
            .locator('select[name="billing\\.state"]')
            .selectOption(address.state);
        await this.page
            .getByRole("textbox", { name: "City" })
            .fill(address.city);
        await this.page
            .getByRole("textbox", { name: "Zip/Postcode" })
            .fill(address.postcode);
        await this.page
            .getByRole("textbox", { name: "Phone" })
            .fill(address.phone);

        return address;
    }

    /** Advance the guest billing step. */
    async proceedAsGuest(
        address: GuestAddress = guestAddress(),
    ): Promise<GuestAddress> {
        await this.openCheckout();
        await this.fillGuestAddress(address);
        await this.proceedButton.click();

        return address;
    }

    /** Finish checkout from the current step. */
    async completeCheckoutHere(
        options: {
            shipping?: ShippingMethod | null;
            payment?: PaymentMethod;
        } = {},
    ): Promise<string> {
        await this.fillGuestAddress();
        await this.proceedButton.click();

        if (options.shipping !== null) {
            await this.chooseShipping(options.shipping ?? "free");
        }

        await this.choosePayment(options.payment ?? "moneytransfer");

        return this.placeOrder();
    }

    /** Check which line is present in the summary. */
    async expectCheckoutSummaryShowsOnly(
        present: string,
        absent: string,
    ): Promise<void> {
        await expect(this.page).toHaveURL(/checkout\/onepage/);

        await expect(this.summaryItemName(present)).toHaveCount(1);

        await expect(this.summaryItemName(absent)).toHaveCount(0);
    }

    /** Save a new address for the current buyer. */
    async proceedWithNewAddress(
        address: GuestAddress = guestAddress(),
    ): Promise<GuestAddress> {
        await this.openCheckout();
        await this.addNewAddressOption.click();
        await this.fillGuestAddress(address);
        await this.saveAddressButton.click();
        await this.proceedButton.click();

        return address;
    }

    /** Choose shipping and verify the selected input. */
    async chooseShipping(method: ShippingMethod) {
        const id = SHIPPING_IDS[method];

        await this.page
            .locator(`label[for="${id}"]`)
            .filter({ hasText: /\S/ })
            .click();

        await expect(this.page.locator(`input#${id}`)).toBeChecked();
    }

    /** Wait for the payment POST and expose its saved cart. */
    async choosePayment(method: PaymentMethod) {
        const [saved] = await Promise.all([
            this.page.waitForResponse(
                (response) =>
                    response.request().method() === "POST" &&
                    new URL(response.url()).pathname ===
                        "/api/checkout/onepage/payment-methods",
            ),
            this.page
                .locator(`label[for="${method}"]`)
                .filter({ hasText: /\S/ })
                .click(),
        ]);

        expect(saved.ok()).toBe(true);
        await expect(this.page.locator(`input#${method}`)).toBeChecked();
        return saved;
    }

    /** Submit once and read the confirmed order reference. */
    async placeOrder(): Promise<string> {
        await this.waitForPaymentMethodSaved();

        await expect(this.placeOrderButton).toBeEnabled({ timeout: 60 * 1000 });

        const orderResponse = this.page.waitForResponse(
            (response) =>
                response.url().includes("/api/checkout/onepage/orders") &&
                response.request().method() === "POST",
            { timeout: 90 * 1000 },
        );

        await this.placeOrderButton.click();

        await this.assertOrderAccepted(await orderResponse);

        await expect(this.page).toHaveURL(/checkout\/onepage\/success/, {
            timeout: 30 * 1000,
        });

        return this.readOrderId();
    }

    /** Send duplicate submissions and verify both success redirects. */
    async placeOrderTwiceAtOnce(): Promise<string> {
        await this.waitForPaymentMethodSaved();

        await expect(this.placeOrderButton).toBeEnabled({ timeout: 60 * 1000 });

        const responses = await this.page.evaluate(postSimultaneously, {
            path: "api/checkout/onepage/orders",
            times: 2,
        });

        for (const response of responses) {
            expect(response.status).toBe(200);
            expect(response.body.data.redirect_url).toMatch(
                /checkout\/onepage\/success/,
            );
        }

        await this.page.goto(responses[0].body.data.redirect_url);

        await expect(this.page).toHaveURL(/checkout\/onepage\/success/);

        return this.readOrderId();
    }

    /** Parse the numeric reference on the success page. */
    async readOrderId(): Promise<string> {
        const text = await this.orderIdHeading.innerText();
        const match = text.match(/#\s*(\d+)/);

        if (!match) {
            throw new Error(
                `Order id not found on the success page: "${text}"`,
            );
        }

        return match[1];
    }

    /** Complete the selected billing, shipping and payment path. */
    async completeCheckout(
        options: {
            shipping?: ShippingMethod | null;
            payment?: PaymentMethod;
            address?: "saved" | "guest" | "new";
        } = {},
    ): Promise<string> {
        const address = options.address ?? "saved";

        if (address === "guest") {
            await this.proceedAsGuest();
        } else if (address === "new") {
            await this.proceedWithNewAddress();
        } else {
            await this.proceedWithSavedAddress();
        }

        if (options.shipping !== null) {
            await this.chooseShipping(options.shipping ?? "free");
        }

        await this.choosePayment(options.payment ?? "moneytransfer");

        return this.placeOrder();
    }

    /** Attempt to leave the basket without assuming success. */
    async attemptCheckoutFromCart(): Promise<void> {
        await this.visit("checkout/cart");
        await this.dismissCookieNoticeIfShown();
        await this.proceedToCheckoutLink.click();
    }

    /** Update the billing country. */
    async changeGuestCountry(country: string): Promise<void> {
        await this.guestCountrySelect.selectOption(country);
    }

    /** Replace the street in the guest address. */
    async editGuestStreet(street: string): Promise<void> {
        await this.guestStreetInput.fill(street);
    }

    /** Submit the adjusted address. */
    async proceedWithEditedAddress(): Promise<void> {
        await this.proceedButton.click();
    }

    /** Verify that digital checkout omits shipping. */
    async expectNoShippingStep(): Promise<void> {
        await expect(this.page.locator('label[for="free_free"]')).toHaveCount(
            0,
        );
    }

    /** Verify that shipping choices are available. */
    async expectShippingMethodsOffered(): Promise<void> {
        await expect(this.freeShippingOption).toBeVisible();
    }

    /** Verify that checkout requires authentication. */
    async expectSignInRequired(): Promise<void> {
        await expect(this.page).toHaveURL(/customer\/login/);
    }

    /** Verify that the shopper remains in the basket. */
    async expectStillOnCart(): Promise<void> {
        await expect(this.page).toHaveURL(/checkout\/cart/);
    }

    /** Check the minimum order notice against the configured amount. */
    async expectMinimumOrderNotice(amount: string): Promise<void> {
        await expect(this.minimumOrderNotice).toContainText(amount);
    }

    /** Check the region selected for the guest. */
    async expectGuestState(state: string): Promise<void> {
        await expect(this.guestStateSelect).toHaveValue(state);
    }

    /** Verify required region feedback. */
    async expectStateRequiredError(): Promise<void> {
        await expect(
            this.page.getByText("The State field is required"),
        ).toBeVisible();
    }

    /** Verify that shipping is unavailable. */
    async expectShippingMethodsNotOffered(): Promise<void> {
        await expect(this.freeShippingOption).toHaveCount(0);
    }

    /** Check the address update confirmation. */
    async expectAddressUpdatedNotice(): Promise<void> {
        await expect(this.addressUpdatedNotice).toBeVisible();
        await expect(this.proceedButton).toBeVisible();
    }

    /** Check that the stale address confirmation has cleared. */
    async expectAddressUpdatedNoticeCleared(): Promise<void> {
        await expect(this.addressUpdatedNotice).toBeHidden();
    }

    /** Match the card by the complete product name. */
    protected productCard(productName: string) {
        return this.page
            .locator("div.group")
            .filter({ has: this.page.locator(`p:text-is("${productName}")`) });
    }

    /** Find the current selling price on the named card. */
    protected cardSellingPrice(productName: string) {
        return this.productCard(productName)
            .locator("div.flex-wrap > p:not(.line-through):not(.price-label)")
            .filter({ visible: true });
    }

    /** Find the original price for a discounted product. */
    protected cardStruckPrice(productName: string) {
        return this.productCard(productName)
            .locator("div.flex-wrap > p.line-through")
            .filter({ visible: true });
    }

    /** Identify the form that submits a product ID. */
    protected get productForm() {
        return this.page.locator('form:has(input[name="product_id"])');
    }

    /** Locate the purchase action inside the product form. */
    protected get addToCartButton() {
        return this.productForm.getByRole("button", { name: "Add To Cart" });
    }

    /** Select the active notification for this viewport. */
    protected get addCartSuccess() {
        return this.page
            .getByText("Item Added Successfully")
            .filter({ visible: true });
    }

    /** Locate the reference on the confirmation page. */
    protected get orderIdHeading() {
        return this.page.locator("p.text-xl").filter({ hasText: /#\s*\d+/ });
    }

    /** Find the downloadable file control. */
    protected get downloadableLinkOption() {
        return this.page.locator("label.icon-uncheck");
    }

    /** Match a download option by title. */
    protected downloadableLinkByTitle(title: string) {
        return this.page
            .locator("div.flex.select-none.items-center")
            .filter({ hasText: title })
            .locator("label.icon-uncheck");
    }

    /** Locate an event ticket selection. */
    protected get eventTicket() {
        return this.page.locator(
            'div.place-items-end>div.flex>button.icon-plus[aria-label="Increase Quantity"]',
        );
    }

    /** Find the hourly rental option. */
    protected get hourlyRadio() {
        return this.page.locator(
            'span.flex>label[for="booking[hourly]"].icon-radio-unselect',
        );
    }

    /** Find the daily rental option. */
    protected get dailyRadio() {
        return this.page.locator(
            'span.flex>label[for="booking[daily]"].icon-radio-unselect',
        );
    }

    /** Locate a single booking date. */
    protected get bookingDateInput() {
        return this.page.locator('input[name="booking[date]"]');
    }

    /** Locate the start date of a rental. */
    protected get bookingDateFromInput() {
        return this.page.locator('input[name="booking[date_from]"]');
    }

    /** Locate the end date of a rental. */
    protected get bookingDateToInput() {
        return this.page.locator('input[name="booking[date_to]"]');
    }

    /** Find the available booking slots. */
    protected get bookingSlotSelect() {
        return this.page.locator('select[name="booking[slot]"]');
    }

    /** Locate the first time selector for a slot. */
    protected get bookingSlotStartSelect() {
        return this.page.locator('select[name="booking[slot][from]"]');
    }

    /** Locate the last time selector for a slot. */
    protected get bookingSlotEndSelect() {
        return this.page.locator('select[name="booking[slot][to]"]');
    }

    /** Restrict date selection to the open calendar. */
    protected get flatpickrOpenCalendar() {
        return this.page.locator(".flatpickr-calendar.open");
    }

    /** Find available dates in the active calendar. */
    protected get flatpickrOpenEnabledDates() {
        return this.page.locator(
            ".flatpickr-calendar.open .flatpickr-day:not(.disabled):not(.prevMonthDay):not(.nextMonthDay)",
        );
    }

    /** Exclude today when a future booking is required. */
    protected get flatpickrOpenEnabledDatesAfterToday() {
        return this.page.locator(
            ".flatpickr-calendar.open .flatpickr-day:not(.disabled):not(.prevMonthDay):not(.nextMonthDay):not(.today)",
        );
    }

    /** Locate the current month in the active picker. */
    protected get flatpickrMonthLabel() {
        return this.page.locator(
            ".flatpickr-calendar.open .flatpickr-current-month",
        );
    }

    /** Locate forward navigation in the active picker. */
    protected get flatpickrNextMonthButton() {
        return this.page.locator(
            ".flatpickr-calendar.open .flatpickr-next-month",
        );
    }

    /** Identify the cart drawer by its heading. */
    protected get miniCartDrawer() {
        return this.page
            .locator("div.fixed")
            .filter({
                has: this.page.locator("p", {
                    hasText: /^\s*Shopping Cart\s*$/,
                }),
            })
            .filter({ visible: true });
    }

    /** Locate cart line detail toggles. */
    protected get cartSummaryToggles() {
        return this.miniCartDrawer.getByRole("button", { name: "See Details" });
    }

    /** Find the drawer close action. */
    protected get cartDismissButton() {
        return this.page.getByRole("button", { name: "Close drawer" });
    }

    /** Provide the document body for keyboard actions. */
    protected get pageBody() {
        return this.page.locator("body");
    }

    /** Locate the notice for noncancelable bookings. */
    protected get bookingItemsWillNotBeCanceledText() {
        return this.page.getByText("Booking Items Will Not Be Canceled");
    }

    /** Find the cancellation restriction message. */
    protected get cancellationNotAllowedText() {
        return this.page.getByText("Cancellation Not Allowed");
    }

    /** Locate the header cart shortcut. */
    protected get shoppingCartButton() {
        return this.page.getByRole("button", { name: "Shopping Cart" });
    }

    /** Wait for the calendar to settle on a different month. */
    protected async goToNextFlatpickrMonth() {
        const current = await this.flatpickrMonthLabel.first().innerText();

        await this.flatpickrNextMonthButton.click();

        await expect
            .poll(
                async () => {
                    const months =
                        await this.flatpickrMonthLabel.allInnerTexts();

                    return months.length === 1 ? months[0] : current;
                },
                {
                    message:
                        "the calendar kept sliding between months instead of settling on the next one",
                },
            )
            .not.toBe(current);
    }

    /** Locate the visible search box across responsive layouts. */
    private get searchInput() {
        return this.page
            .getByPlaceholder("Search products here")
            .filter({ visible: true });
    }

    /** Match the visible product name in the summary. */
    private summaryItemName(productName: string) {
        return this.page
            .getByText(productName, { exact: true })
            .filter({ visible: true });
    }

    /** Locate the link from the cart to checkout. */
    private get proceedToCheckoutLink() {
        return this.page.getByRole("link", { name: "Proceed To Checkout" });
    }

    /** Locate the consent action inside the cookie banner. */
    private get cookieAcceptButton() {
        return this.page
            .locator(".js-cookie-consent")
            .getByRole("button", { name: "Accept" });
    }

    /** Clear any banner that would cover checkout actions. */
    private async dismissCookieNoticeIfShown() {
        if (await this.cookieAcceptButton.isVisible()) {
            await this.cookieAcceptButton.click();

            await expect(this.cookieAcceptButton).toBeHidden();
        }
    }

    /** Locate the new billing address option. */
    private get addNewAddressOption() {
        return this.page.getByText("Add new address");
    }

    /** Locate the action that advances the address step. */
    private get proceedButton() {
        return this.page.getByRole("button", { name: "Proceed" });
    }

    /** Locate the address form submission action. */
    private get saveAddressButton() {
        return this.page.getByRole("button", { name: "Save" });
    }

    /** Select billing address labels with readable text. */
    private get savedBillingAddressOptions() {
        return this.page
            .locator('label[for^="billing_address_id_"]')
            .filter({ hasText: /\S/ });
    }

    /** Locate the billing country selector. */
    private get guestCountrySelect() {
        return this.page.locator('select[name="billing\\.country"]');
    }

    /** Locate the region selector for the chosen country. */
    private get guestStateSelect() {
        return this.page.locator('select[name="billing\\.state"]');
    }

    /** Locate the editable billing street field. */
    private get guestStreetInput() {
        return this.page.getByRole("textbox", { name: "Street Address" });
    }

    /** Find the free shipping label. */
    private get freeShippingOption() {
        return this.page
            .locator('label[for="free_free"]')
            .filter({ hasText: /\S/ });
    }

    /** Locate minimum order validation. */
    private get minimumOrderNotice() {
        return this.page.getByText(/Minimum order amount is/);
    }

    /** Locate the live address confirmation. */
    private get addressUpdatedNotice() {
        return this.page
            .getByRole("status")
            .filter({ hasText: "Your address has been updated" });
    }

    /** Find the final order submission button. */
    private get placeOrderButton() {
        return this.page.getByRole("button", { name: "Place Order" });
    }

    /** Report a failed order submission with its HTTP status. */
    private async assertOrderAccepted(response: Response) {
        if (response.ok()) {
            return;
        }

        const body = await response.text().catch(() => "");
        const payload = parseJson(body);
        const message =
            payload?.message ??
            payload?.data?.message ??
            body.trim().slice(0, 300);

        throw new Error(`checkout failed (${response.status()}): ${message}`);
    }

    /** Wait until the current cart exposes its selected payment method. */
    private async waitForPaymentMethodSaved() {
        const buyNow = new URL(this.page.url()).searchParams.get("buy_now");

        const summaryUrl = buyNow
            ? `api/checkout/onepage/summary?buy_now=${encodeURIComponent(buyNow)}`
            : "api/checkout/onepage/summary";

        await expect
            .poll(
                async () => {
                    const response = await this.page.request
                        .get(summaryUrl)
                        .catch(() => null);

                    if (!response || !response.ok()) {
                        return null;
                    }

                    const body = await response.json().catch(() => null);

                    return body?.data?.payment_method ?? null;
                },
                {
                    message:
                        "the selected payment method was never saved on the cart",
                    timeout: 30 * 1000,
                },
            )
            .not.toBeNull();
    }
}

function parseJson(body: string): any {
    try {
        return JSON.parse(body);
    } catch {
        return null;
    }
}
