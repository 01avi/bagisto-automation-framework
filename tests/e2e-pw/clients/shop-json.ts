import type { APIResponse } from "@runner-types";

type Response = Pick<APIResponse, "status" | "headers" | "json" | "dispose">;

interface Session {
    get(path: string, options: { maxRedirects: number }): Promise<Response>;
}

interface Product {
    id: number;
    sku: string;
    name: string;
    url_key: string;
    is_saleable: boolean;
}

interface CartLine {
    id: number;
    name: string;
    product_url_key: string;
    quantity: number;
    price: number | string;
    total: number | string;
}

interface Cart {
    id: number;
    items: CartLine[];
    grand_total: number | string;
}

/** Accept numeric JSON amounts and Bagisto decimal strings. */
function isAmount(value: unknown): boolean {
    return (
        (typeof value === "number" && Number.isFinite(value))
        || (typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value))
    );
}

/** Require a positive identifier or item count. */
function positive(value: unknown): value is number {
    return (
        typeof value === "number" && Number.isSafeInteger(value) && value > 0
    );
}

/** Validate the fields used to link a cart line to its catalog entry. */
function isLine(value: unknown): value is CartLine {
    if (typeof value !== "object" || value === null) return false;
    const line = value as Partial<CartLine>;
    return (
        positive(line.id)
        && typeof line.name === "string"
        && typeof line.product_url_key === "string"
        && positive(line.quantity)
        && isAmount(line.price)
        && isAmount(line.total)
    );
}

/** Check the cart identity, totals and each line before returning typed data. */
function parseCart(value: unknown): Cart {
    const cart = value as Partial<Cart> | null;
    if (
        !positive(cart?.id)
        || !Array.isArray(cart?.items)
        || !cart.items.every(isLine)
        || !isAmount(cart.grand_total)
    ) {
        throw new Error("Shop returned an invalid cart");
    }
    return cart as Cart;
}

/** Validate the identity fields used to correlate catalog entries. */
function isProduct(value: unknown): value is Product {
    return (
        typeof value === "object"
        && value !== null
        && "id" in value
        && positive(value.id)
        && "url_key" in value
        && typeof value.url_key === "string"
        && "is_saleable" in value
        && typeof value.is_saleable === "boolean"
        && "sku" in value
        && typeof value.sku === "string"
        && "name" in value
        && typeof value.name === "string"
    );
}

export class ShopJson {
    /** Hold the actor's request context for the lifetime of its page. */
    private readonly request: Session;

    /** Reuse the current actor's browser session without copying cookies. */
    constructor(request: Session) {
        this.request = request;
    }

    /** Read the first page, optionally scoped to a factory product. */
    async products(query?: string): Promise<Product[]> {
        const suffix = query ? "?" + new URLSearchParams({ query }) : "";
        const data = await this.read("api/products" + suffix, "products");
        if (!Array.isArray(data) || !data.every(isProduct)) {
            throw new Error("Shop products returned an invalid catalog");
        }
        return data;
    }

    /** Distinguish an empty session from a malformed cart. */
    async cart(): Promise<Cart | null> {
        const data = await this.read("api/checkout/cart", "cart");
        return data === null ? null : parseCart(data);
    }

    /** Require an active cart for the checkout summary. */
    async summary(): Promise<Cart> {
        return parseCart(
            await this.read("api/checkout/onepage/summary", "summary"),
        );
    }

    /** Reject redirects and non-JSON content without logging response bodies. */
    private async read(path: string, resource: string): Promise<unknown> {
        const response = await this.request.get(path, {
            maxRedirects: 0,
        });

        try {
            const type = response.headers()["content-type"] ?? "";

            if (
                response.status() !== 200
                || !/^application\/json(?:;|$)/i.test(type)
            ) {
                throw new Error(
                    `Shop ${resource} returned unexpected HTTP response (${response.status()})`,
                );
            }

            const body = await response.json().catch(() => undefined);

            return body?.data;
        } finally {
            await response.dispose();
        }
    }
}
