import { createHash } from "node:crypto";

interface Scope {
    run: string;
    shard: number;
    worker: number;
    testId: string;
    repeat: number;
    attempt: number;
}

/** Generate deterministic, bounded identifiers for each test attempt. */
export function createFactory(scope: Scope) {
    const key = [
        scope.run,
        scope.shard,
        scope.worker,
        scope.testId,
        scope.repeat,
        scope.attempt,
    ];
    const prefix = createHash("sha256")
        .update(JSON.stringify(key))
        .digest("hex")
        .slice(0, 16);
    let sequence = 0;
    const next = () => `${prefix}-${++sequence}`;

    return {
        buyerEmail: () => `buyer-${next()}@example.com`,
        simple: (price = 199, inventory = 100) => {
            const id = next();

            return {
                type: "simple" as const,
                sku: `SKU-${id}`,
                name: `simple-${id}`,
                shortDescription: "Short desc",
                description: "Full desc",
                price,
                inventory,
                weight: 1,
            };
        },
    };
}
