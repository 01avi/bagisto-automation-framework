import type { Page } from "@playwright/test";
import { postSimultaneously } from "@shared/simultaneous-posts";
import { expect, test } from "../../setup";
import { ProductCreatePage } from "../../pages/admin/catalog/products/ProductCreatePage";
import { ProductListPage } from "../../pages/admin/catalog/products/ProductListPage";
import { OrderPage } from "../../pages/shop/OrderPage";
import { SimpleProductCheckout } from "../../pages/shop/checkout/product-types/SimpleProductCheckout";
import { loginAsCustomer, addAddress } from "../../utils/customer";
import { formatPrice } from "../../utils/prices";

/** Correlate the customer cart and its single line with the saved payment response. */
async function prepareOrder(page: Page, name: string, price: number) {
    const checkout = new SimpleProductCheckout(page);
    await addAddress(page);
    await checkout.addSimpleProductToCart(name);
    const response = await page.request.get("api/checkout/cart");
    expect(response.ok()).toBe(true);
    const { data: cart } = await response.json();
    await response.dispose();
    expect(cart.items).toHaveLength(1);
    const [item] = cart.items;
    expect(item).toMatchObject({ name, quantity: 1 });
    expect(item.id).toBeGreaterThan(0);
    expect(cart.customer_id).toBeGreaterThan(0);

    await checkout.proceedWithSavedAddress();
    await checkout.chooseShipping("free");
    const saved = await checkout.choosePayment("cashondelivery");
    const { cart: paid } = await saved.json();
    expect(paid.id).toBe(cart.id);
    expect(paid.items.map((line: { id: number }) => line.id)).toEqual([
        item.id,
    ]);
    expect(Number(paid.grand_total)).toBe(price);
    await expect(
        page.getByRole("button", { name: "Place Order" }),
    ).toBeEnabled();
    return { buyer: cart.customer_id, cart: cart.id, line: item.id };
}

test(
    "only one buyer can order the last unit from two independent carts",
    { tag: "@journey" },
    async ({ adminPage, buyerPage, shopPage, factory, resources }) => {
        const product = factory.simple(199, 1);
        const list = new ProductListPage(adminPage);
        resources.defer(() => list.deleteProductsIfPresent([product.name]));
        await new ProductCreatePage(adminPage).createProduct(product);
        expect(buyerPage.context()).not.toBe(shopPage.context());
        await loginAsCustomer(shopPage);
        const first = await prepareOrder(
            buyerPage,
            product.name,
            product.price,
        );
        const second = await prepareOrder(
            shopPage,
            product.name,
            product.price,
        );
        expect(first.buyer).not.toBe(second.buyer);
        expect(first.cart).not.toBe(second.cart);
        expect(first.line).not.toBe(second.line);

        const pages = [buyerPage, shopPage];
        const outcomes = await Promise.all(
            pages.map(async (page) => {
                const [result] = await page.evaluate(postSimultaneously, {
                    path: "api/checkout/onepage/orders",
                    times: 1,
                });
                expect(result.status).toBe(200);
                return new URL(result.body.data.redirect_url).pathname;
            }),
        );
        const success = "/checkout/onepage/success";
        expect([...outcomes].sort()).toEqual(["/checkout/cart", success]);
        const winner = pages[outcomes.indexOf(success)];
        const loser = pages[outcomes.indexOf("/checkout/cart")];
        await winner.goto("checkout/onepage/success");
        const orderId = await new SimpleProductCheckout(winner).readOrderId();
        const orders = new OrderPage(winner);
        await orders.expectOrderListed(
            orderId,
            "Pending",
            formatPrice(product.price),
        );
        await orders.expectOrdersListed(1);
        const [history] = await Promise.all([
            loser.waitForResponse(
                (response) =>
                    response.request().resourceType() === "xhr" &&
                    new URL(response.url()).pathname ===
                        "/customer/account/orders",
            ),
            new OrderPage(loser).expectOrdersListed(0),
        ]);
        expect(history.ok()).toBe(true);
        expect((await history.json()).records).toEqual([]);
    },
);
