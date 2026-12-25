import { test, expect } from "../setup";
import { ProductCreatePage } from "../pages/admin/catalog/products/ProductCreatePage";
import { ProductListPage } from "../pages/admin/catalog/products/ProductListPage";
import { SearchPage } from "../pages/shop/SearchPage";

test(
    "search results must match both the query and the selected price range",
    { tag: "@journey" },
    async ({ adminPage, shopPage, factory, resources }) => {
        test.setTimeout(180000);
        const create = new ProductCreatePage(adminPage);
        const grid = new ProductListPage(adminPage);
        const search = new SearchPage(shopPage);
        const match = factory.simple(150);
        const query = match.name.replace(/-/g, "");
        match.name = query + " Jacket";
        const expensive = { ...factory.simple(350), name: query + " Coat" };
        const unrelated = factory.simple(150);

        for (const product of [match, expensive, unrelated]) {
            resources.defer(() => grid.deleteProductsIfPresent([product.name]));
            await create.createProduct(product);
        }

        await search.search(query);
        await search.expectProductShown(match.name);
        await search.expectProductShown(expensive.name);
        await search.expectProductCount(2);

        const params = new URLSearchParams({ query, price: "100,200" });
        const [response] = await Promise.all([
            shopPage.waitForResponse((res) => {
                const url = new URL(res.url());
                return (
                    url.pathname === "/api/products" &&
                    url.searchParams.get("query") === query &&
                    url.searchParams.get("price") === params.get("price")
                );
            }),
            shopPage.goto("search?" + params),
        ]);
        expect(response.ok()).toBe(true);
        await search.expectResultsHeading(query);
        await search.expectProductShown(match.name);
        await search.expectProductCount(1);
        await search.expectProductAbsent(expensive.name);
        await search.expectProductAbsent(unrelated.name);
    },
);
