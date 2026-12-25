import assert from "node:assert/strict";
import test from "node:test";
import { matrix } from "../../../../../../tests/e2e-pw/config/matrix.ts";
import { failure, unstableCases } from "./reporter.ts";
import { compareKnown, reviewExpiry } from "./review.ts";

test("comparison needs explicit opt-in and expires at UTC midnight", () => {
    const expiry = Date.parse(reviewExpiry);
    assert.equal(compareKnown("0", expiry - 1), false);
    assert.equal(compareKnown("1", expiry - 1), true);
    assert.equal(compareKnown("1", expiry), false);
});

test("all ten pairs of binary dimensions cover their four combinations", () => {
    const dimensions = [
        "channel",
        "locale",
        "currency",
        "browser",
        "viewport",
    ] as const;
    for (const [index, first] of dimensions.entries()) {
        for (const second of dimensions.slice(index + 1)) {
            const pairs = new Set(
                matrix.map((row) => row[first] + "/" + row[second]),
            );
            assert.equal(pairs.size, 4, first + " × " + second);
        }
    }
});

test("only conflicting completed outcomes flag a case", () => {
    assert.deepEqual(
        unstableCases([
            { id: "chromium/cart", status: "passed" },
            { id: "firefox/cart", status: "failed" },
            { id: "chromium/cart", status: "interrupted" },
            { id: "firefox/cart", status: "skipped" },
            { id: "mobile/cart", status: "timedOut" },
            { id: "mobile/cart", status: "passed" },
        ]),
        ["mobile/cart"],
    );
});

test("classification distinguishes screenshot and accessibility errors from generic timeouts", () => {
    for (const [message, category] of [
        ["toHaveScreenshot timeout", "visual"],
        ["Accessibility violations", "accessibility"],
        ["net::ERR_FAILED", "infrastructure"],
        ["timeout", "timeout"],
        ["expect(received)", "assertion"],
        ["unexpected", "unclassified"],
    ]) {
        assert.equal(
            failure({ status: "failed", errors: [{ message }] }),
            category,
        );
    }
});
