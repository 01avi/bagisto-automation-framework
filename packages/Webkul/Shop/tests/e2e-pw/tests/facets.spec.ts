import { test, expect } from "../setup";
import { ProductCreatePage } from "../pages/admin/catalog/products/ProductCreatePage";
import { ProductListPage } from "../pages/admin/catalog/products/ProductListPage";
import { ProductEditPage } from "../pages/admin/catalog/products/ProductEditPage";
import { SearchPage } from "../pages/shop/SearchPage";

test(
    "color and size filters return only products matching both facets",
    { tag: "@journey" },
    async ({ adminPage, shopPage, resources, factory }) => {
        const create = new ProductCreatePage(adminPage);
        const edit = new ProductEditPage(adminPage);
        const list = new ProductListPage(adminPage);
        const search = new SearchPage(shopPage);
        const query = factory.simple().name.replace(/-/g, "");
        const names: string[] = [];
        const facets = new Map<string, string>();

        for (const [color, size] of [
            ["Red", "S"],
            ["Green", "S"],
            ["Red", "M"],
        ]) {
            const product = {
                ...factory.simple(),
                name: query + " " + color + " " + size,
            };
            names.push(product.name);
            resources.defer(() => list.deleteProductsIfPresent([product.name]));
            await create.createProduct(product);
            await edit.openProduct(product.name);
            for (const [code, label] of [
                ["color", color],
                ["size", size],
            ]) {
                await edit.selectOption(code, label);
                const id = await adminPage
                    .locator(`input[type="hidden"][name="${code}"]`)
                    .inputValue();
                expect(id).toMatch(/^\d+$/);
                if (!facets.has(code)) facets.set(code, id);
            }
            await edit.save();
        }

        await search.search(query);
        await search.expectProductCount(3);
        for (const name of names) await search.expectProductShown(name);

        const filters = new URLSearchParams({
            query,
            ...Object.fromEntries(facets),
        });
        const [response] = await Promise.all([
            shopPage.waitForResponse((res) => {
                const url = new URL(res.url());
                return (
                    url.pathname === "/api/products" &&
                    [...filters].every(
                        ([key, value]) => url.searchParams.get(key) === value,
                    )
                );
            }),
            shopPage.goto("search?" + filters),
        ]);
        expect(response.ok()).toBe(true);
        await search.expectProductShown(names[0]);
        await search.expectProductCount(1);
        await search.expectProductAbsent(names[1]);
        await search.expectProductAbsent(names[2]);
    },
);
