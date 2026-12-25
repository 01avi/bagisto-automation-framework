import { test, expect } from "../../setup";
import { ProductCreatePage } from "../../pages/admin/catalog/products/ProductCreatePage";
import { ProductEditPage } from "../../pages/admin/catalog/products/ProductEditPage";
import { ProductListPage } from "../../pages/admin/catalog/products/ProductListPage";
import { OmnibusShopPage } from "../../pages/shop/OmnibusShopPage";

test(
    "disabling a product blocks its storefront URL until the same SKU is reactivated",
    { tag: "@journey" },
    async ({ adminPage, shopPage, factory, resources }) => {
        test.setTimeout(180000);
        const product = factory.simple();
        const grid = new ProductListPage(adminPage);
        const editor = new ProductEditPage(adminPage);

        resources.defer(async () => {
            await grid.deleteProductsIfPresent([product.name]);
            await grid.expectProductAbsent(product.name);
        });

        await new ProductCreatePage(adminPage).createSimpleProduct(product);
        await grid.expectProductDetails(product.name, {
            sku: product.sku,
            status: "Active",
        });
        await new OmnibusShopPage(shopPage).openProductPage(product.name);
        const url = shopPage.url();
        const heading = shopPage.getByRole("heading", {
            level: 1,
            name: product.name,
            exact: true,
        });

        await editor.setStatus(product.name, false);
        await grid.expectProductDetails(product.name, {
            sku: product.sku,
            status: "Disable",
        });
        const blocked = await shopPage.goto(url);
        expect(blocked?.status()).toBe(404);
        await expect(shopPage).toHaveURL(url);
        await expect(heading).toHaveCount(0);

        await editor.setStatus(product.name, true);
        await grid.expectProductDetails(product.name, {
            sku: product.sku,
            status: "Active",
        });
        const restored = await shopPage.goto(url);
        expect(restored?.status()).toBe(200);
        await expect(shopPage).toHaveURL(url);
        await expect(heading).toBeVisible();
    },
);
