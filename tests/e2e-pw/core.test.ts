import assert from "node:assert/strict";
import test from "node:test";
import { AdminState } from "./auth/admin-state.ts";
import { ResourceLedger } from "./fixtures/resource-ledger.ts";
import { createFactory } from "./factories/product.ts";
import { ShopJson } from "./clients/shop-json.ts";

test("admin snapshots expire and never cross worker or origin boundaries", () => {
    const session = new AdminState();
    const snapshot = { cookies: [], origins: [] };
    session.save("first", snapshot, 100);
    assert.deepEqual(session.read("first", 101), snapshot);
    assert.equal(new AdminState().read("first", 101), undefined);
    assert.equal(session.read("second", 101), undefined);
    session.save("first", snapshot, 100);
    assert.equal(session.read("first", 100 + 15 * 60 * 1000), undefined);
    assert.equal(session.read("first", 101), undefined);
});

test("reverse teardown survives a partially applied change and runs only once", async () => {
    const events: string[] = [];
    const ledger = new ResourceLedger();
    ledger.defer(async () => {
        events.push("product");
    });
    await assert.rejects(
        ledger.change(
            async () => false,
            async (enabled) => {
                events.push(String(enabled));
                if (enabled) throw new Error("interrupted");
            },
            true,
        ),
        /interrupted/,
    );
    await ledger.cleanup();
    await ledger.cleanup();
    assert.deepEqual(events, ["true", "false", "product"]);
});

test("one broken cleanup cannot prevent another", async () => {
    const ledger = new ResourceLedger();
    let restored = false;
    ledger.defer(async () => {
        restored = true;
    });
    ledger.defer(async () => {
        throw new Error("teardown");
    });
    await assert.rejects(ledger.cleanup(), AggregateError);
    assert.ok(restored);
});

test("factory keys replay within a scope and change across attempts, runs and workers", () => {
    const scope = {
        run: "r",
        worker: 0,
        shard: 1,
        attempt: 0,
        testId: "simple",
        repeat: 0,
    };
    const factory = createFactory(scope);
    const sku = factory.simple().sku;
    assert.equal(createFactory(scope).simple().sku, sku);
    assert.notEqual(factory.simple().sku, sku);
    for (const change of [
        { run: "b" },
        { worker: 1 },
        { attempt: 1 },
        { shard: 2 },
        { testId: "virtual" },
        { repeat: 2 },
    ]) {
        assert.notEqual(
            createFactory({ ...scope, ...change }).simple().sku,
            sku,
        );
    }
});

test("the Shop reader rejects unexpected HTTP responses and malformed product rows", async () => {
    for (const [status, type, body] of [
        [302, "text/html", {}],
        [200, "text/html", {}],
        [200, "application/json", { data: [{}] }],
    ] as const) {
        const client = new ShopJson({
            get: async () => ({
                status: () => status,
                headers: () => ({ "content-type": type }),
                json: async () => body,
                dispose: async () => {},
            }),
        });
        await assert.rejects(client.products(), /Shop products/);
    }
});

test("Shop distinguishes an empty guest cart from an invalid checkout summary", async () => {
    const line = {
        id: 7,
        name: "Jacket",
        product_url_key: "jacket",
        quantity: 2,
        price: "129.0000",
        total: 258,
    };
    const cart = { id: 4, grand_total: "258.00", items: [line] };
    let data: unknown = null;
    let disposed = 0;
    const client = new ShopJson({
        get: async () => ({
            status: () => 200,
            headers: () => ({ "content-type": "application/json" }),
            json: async () => ({ data }),
            dispose: async () => {
                disposed++;
            },
        }),
    });

    assert.equal(await client.cart(), null);
    await assert.rejects(client.summary(), /invalid cart/);
    data = cart;
    assert.deepEqual(await client.summary(), cart);
    for (const invalid of [
        undefined,
        { ...cart, grand_total: "" },
        { ...cart, items: [{ ...line, quantity: 0 }] },
        { ...cart, items: [{ ...line, id: "7" }] },
    ]) {
        data = invalid;
        await assert.rejects(client.cart(), /invalid cart/);
    }
    assert.equal(disposed, 7);
});
