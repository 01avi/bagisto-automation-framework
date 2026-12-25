import { expect, test } from "../../setup";
import { env } from "../../utils/env";
import { ProductCreatePage } from "../../pages/admin/catalog/products/ProductCreatePage";
import { ProductListPage } from "../../pages/admin/catalog/products/ProductListPage";

/** Call only the local extension routes outside browser tracing and cookie storage. */
async function readProduct(
    id: number,
    sku: string,
    transport: "REST" | "GraphQL",
    key?: string,
) {
    if (
        !["http://127.0.0.1:8010", "http://127.0.0.1:8011"].includes(
            env.baseUrl,
        )
    ) {
        throw new Error(
            "Storefront key checks require a disposable loopback store",
        );
    }
    const graph = transport === "GraphQL";
    const path = graph ? "api/graphql" : "api/shop/products/" + id;
    const response = await fetch(new URL(path, env.baseUrl), {
        method: graph ? "POST" : "GET",
        redirect: "error",
        signal: AbortSignal.timeout(45000),
        headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            ...(key ? { "X-STOREFRONT-KEY": key } : {}),
        },
        body: graph
            ? JSON.stringify({
                  query: "query Product($sku: String!) { product(sku: $sku) { sku name price urlKey } }",
                  variables: { sku },
              })
            : undefined,
    });
    expect(response.status, transport).toBe(key ? 200 : 401);
    expect(response.headers.get("content-type")).toMatch(
        /^application\/(?:ld\+)?json/,
    );
    const result = await response.json();
    if (!key) {
        expect(result.error).toBe("missing_key");
        return;
    }
    if (graph) expect(result.errors).toBeUndefined();
    const row = graph ? result.data.product : result;
    if (!graph) expect(row.id).toBe(id);
    return {
        sku: row.sku,
        name: row.name,
        price: row.price,
        urlKey: row.urlKey,
    };
}

test.skip(
    !process.env.BAGISTO_STOREFRONT_KEY,
    "Requires the optional Bagisto API extension and a local storefront key",
);

test(
    "Shop REST and GraphQL require a key and expose the same published product",
    { tag: "@contract" },
    async ({ adminPage, factory, resources, shopJson }) => {
        const key = process.env.BAGISTO_STOREFRONT_KEY;
        if (!key) throw new Error("Missing storefront key in worker");
        const product = factory.simple(137, 2);
        const list = new ProductListPage(adminPage);
        resources.defer(() => list.deleteProductsIfPresent([product.name]));
        await new ProductCreatePage(adminPage).createProduct(product);
        const rows = await shopJson.products(product.name);
        expect(rows).toHaveLength(1);
        const [published] = rows;
        expect(published.sku).toBe(product.sku);
        for (const protocol of ["REST", "GraphQL"] as const) {
            await readProduct(published.id, product.sku, protocol);
            expect(
                await readProduct(published.id, product.sku, protocol, key),
            ).toEqual({
                sku: product.sku,
                name: product.name,
                price: product.price,
                urlKey: published.url_key,
            });
        }
    },
);
