import { postSimultaneously } from "@shared/simultaneous-posts";
import { test, expect } from "../../setup";
import { ProductCreatePage } from "../../pages/admin/catalog/products/ProductCreatePage";
import { ProductListPage } from "../../pages/admin/catalog/products/ProductListPage";
import { CartPage } from "../../pages/shop/CartPage";
import { SearchPage } from "../../pages/shop/SearchPage";
import { formatPrice } from "../../utils/prices";

test(
    "guest cart rejects zero quantity and carries the published SKU through checkout summary",
    { tag: "@contract" },
    async ({ adminPage, shopPage, shopJson, factory, resources }) => {
        const product = factory.simple(129, 5);
        const list = new ProductListPage(adminPage);
        resources.defer(() => list.deleteProductsIfPresent([product.name]));
        await new ProductCreatePage(adminPage).createProduct(product);

        const search = new SearchPage(shopPage);
        await search.search(product.name);
        await search.expectProductShown(product.name);
        const matches = await shopJson.products(product.name);
        expect(matches).toHaveLength(1);
        const [published] = matches;
        expect(published.sku).toBe(product.sku);
        expect(published.name).toBe(product.name);
        expect(published.url_key).toBeTruthy();

        const add = async (quantity: number) => {
            const [result] = await shopPage.evaluate(postSimultaneously, {
                path: "api/checkout/cart",
                payload: { product_id: published.id, quantity },
                times: 1,
            });
            return result;
        };

        expect(await shopJson.cart()).toBeNull();
        const invalid = await add(0);
        expect(invalid.status).toBe(422);
        expect(invalid.body.errors.quantity).toEqual([expect.any(String)]);
        expect(await shopJson.cart()).toBeNull();

        const added = await add(2);
        expect(added.status).toBe(200);
        const cart = new CartPage(shopPage);
        await cart.openCart();
        try {
            const basket = await shopJson.cart();
            if (!basket)
                throw new Error("Guest cart missing after successful add");
            expect(basket.id).toBe(added.body.data.id);
            expect(basket.items).toHaveLength(1);
            const [line] = basket.items;
            expect(line.id).toBe(added.body.data.items[0].id);
            expect(line.name).toBe(product.name);
            expect(line.product_url_key).toBe(published.url_key);
            expect(line.quantity).toBe(2);
            expect(Number(line.price)).toBe(product.price);
            const total = product.price * line.quantity;
            expect(Number(line.total)).toBe(total);
            expect(Number(basket.grand_total)).toBe(total);
            const summary = await shopJson.summary();
            expect(summary.id).toBe(basket.id);
            expect(summary.items).toHaveLength(1);
            const [checkoutLine] = summary.items;
            expect(checkoutLine.id).toBe(line.id);
            expect(checkoutLine.product_url_key).toBe(published.url_key);
            expect(checkoutLine.quantity).toBe(line.quantity);
            expect(Number(checkoutLine.price)).toBe(product.price);
            expect(Number(checkoutLine.total)).toBe(total);
            expect(Number(summary.grand_total)).toBe(total);
            await cart.expectCartQuantity(product.name, line.quantity);
            await cart.expectSummaryAmount("Grand Total", formatPrice(total));
        } finally {
            await cart.removeFromCart(product.name);
        }
        await cart.expectCartEmpty();
        expect(await shopJson.cart()).toBeNull();
    },
);
