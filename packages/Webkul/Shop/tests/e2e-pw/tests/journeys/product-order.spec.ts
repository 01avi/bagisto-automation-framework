import { postSimultaneously } from "@shared/simultaneous-posts";
import { test, expect } from "../../setup";
import { ProductCreatePage } from "../../pages/admin/catalog/products/ProductCreatePage";
import { ProductListPage } from "../../pages/admin/catalog/products/ProductListPage";
import { RuleCreatePage } from "../../pages/admin/marketing/promotion/RuleCreatePage";
import { RuleDeletePage } from "../../pages/admin/marketing/promotion/RuleDeletePage";
import { CartPage } from "../../pages/shop/CartPage";
import { OrderPage } from "../../pages/shop/OrderPage";
import { SimpleProductCheckout } from "../../pages/shop/checkout/product-types/SimpleProductCheckout";
import { addAddress } from "../../utils/customer";
import { formatPrice } from "../../utils/prices";
import { fulfill } from "../../workflows/fulfill";

test(
    "one discounted SKU is reserved, shipped, requested for return and refunded",
    { tag: "@journey" },
    async ({ adminPage, buyerPage, factory, resources, shopJson }) => {
        const product = { ...factory.simple(199, 1), allowRma: true };
        const list = new ProductListPage(adminPage);
        resources.defer(() => list.deleteProductsIfPresent([product.name]));
        await new ProductCreatePage(adminPage).createProduct(product);
        const coupon = product.sku.replaceAll("-", "");
        const rule = await new RuleCreatePage(
            adminPage,
        ).createFixedCartRuleWithCoupon(coupon, "10");
        resources.defer(() =>
            new RuleDeletePage(adminPage).deleteCartRulesIfPresent([rule]),
        );
        const catalog = await shopJson.products(product.name);
        expect(catalog).toHaveLength(1);
        const [published] = catalog;
        expect(published.sku).toBe(product.sku);
        expect(published.is_saleable).toBe(true);
        await addAddress(buyerPage);
        const [added] = await buyerPage.evaluate(postSimultaneously, {
            path: "api/checkout/cart",
            payload: { product_id: published.id, quantity: 1 },
            times: 1,
        });
        expect(added.status).toBe(200);
        const cart = new CartPage(buyerPage);
        await cart.openCart();
        await cart.applyCoupon(coupon);
        const total = product.price - 10;
        await cart.expectSummaryAmount("Grand Total", formatPrice(total));
        const checkout = new SimpleProductCheckout(buyerPage);
        await checkout.proceedWithSavedAddress();
        await checkout.chooseShipping("free");
        const payment = await checkout.choosePayment("moneytransfer");
        const { cart: saved } = await payment.json();
        expect(saved.id).toBe(added.body.data.id);
        expect(saved.items).toHaveLength(1);
        expect(saved.items[0].id).toBe(added.body.data.items[0].id);
        expect(saved.items[0].product_url_key).toBe(published.url_key);
        expect(Number(saved.items[0].price)).toBe(product.price);
        expect(saved.coupon_code).toBe(coupon);
        expect(saved.shipping_method).toBe("free_free");
        expect(saved.payment_method).toBe("moneytransfer");
        expect(Number(saved.grand_total)).toBe(total);
        const order = await checkout.placeOrder();
        await new OrderPage(buyerPage).expectOrderListed(
            order,
            "Pending",
            formatPrice(total),
        );
        await expect
            .poll(
                async () =>
                    (await shopJson.products(product.name)).find(
                        (item) => item.id === published.id,
                    )?.is_saleable,
            )
            .toBe(false);
        await fulfill(
            adminPage,
            buyerPage,
            order,
            formatPrice(total),
            product.name,
        );
        await expect
            .poll(
                async () =>
                    (await shopJson.products(product.name)).find(
                        (item) => item.id === published.id,
                    )?.is_saleable,
            )
            .toBe(true);
    },
);
