import { expect, test, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { postSimultaneously } from "@shared/simultaneous-posts";
import { AuthPage } from "../pages/shop/AuthPage";
import { CartPage } from "../pages/shop/CartPage";
import { SimpleProductCheckout } from "../pages/shop/checkout/product-types/SimpleProductCheckout";
import { catalog, isolate } from "./catalog";
import { compareKnown, reviewExpiry } from "./review";
import { matrix } from "../../../../../../tests/e2e-pw/config/matrix";

interface AxeResult {
    violations: { id: string; impact: string; nodes: { target: string[] }[] }[];
    incomplete: { id: string }[];
}

const observed: Record<string, Record<string, number>> = {
    login: { "color-contrast": 2, "email-error-description": 1 },
    catalog: { list: 5, "nested-interactive": 6 },
    cart: { "link-name": 1, "nested-interactive": 1 },
    checkout: {
        "color-contrast": 1,
        "nested-interactive": 1,
        "select-name": 1,
    },
};

/** By default every finding fails. Comparison mode limits existing counts until review. */
function check(screen: string, counts: Record<string, number>) {
    const compare = compareKnown();
    for (const [rule, count] of Object.entries(counts)) {
        const limit = compare ? (observed[screen]?.[rule] ?? 0) : 0;
        const description = `${screen} / ${rule}: ${count} affected. Shop QA review by ${reviewExpiry}.`;
        test.info().annotations.push({ type: "accessibility", description });
        expect
            .soft(count, "Accessibility violations: " + description)
            .toBeLessThanOrEqual(limit);
    }
}

/** Load only the reviewed axe-core build into the current document. */
async function scan(page: Page, screen: string) {
    const file = process.env.AXE_CORE_PATH;
    if (!file)
        throw new Error("Set AXE_CORE_PATH to axe-core 4.10.3 axe.min.js");
    const source = readFileSync(file);
    expect(createHash("sha256").update(source).digest("hex")).toBe(
        "880970c081707360e64f34cea25ff91892f5bc95675b0776925b9709dd8a68bb",
    );
    await page.addScriptTag({ content: source.toString("utf8") });
    const findings = await page.evaluate(async () => {
        const { axe } = window as unknown as {
            axe: {
                run: (context: Document, options: object) => Promise<AxeResult>;
            };
        };
        const result = await axe.run(document, {
            runOnly: {
                type: "tag",
                values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
            },
        });
        return {
            violations: result.violations.map((rule) => ({
                id: rule.id,
                impact: rule.impact,
                targets: rule.nodes.map((node) => node.target.join(" ")),
            })),
            incomplete: result.incomplete.map((rule) => rule.id),
        };
    });
    await test.info().attach(screen + "-axe.json", {
        body: JSON.stringify(findings, null, 2),
        contentType: "application/json",
    });
    const counts = Object.fromEntries(
        findings.violations.map((rule) => [rule.id, rule.targets.length]),
    );
    console.log(screen, JSON.stringify(counts));
    if (screen !== "control") check(screen, counts);
    return counts;
}

test("scanner detects an unnamed action in a deliberately broken fixture @a11y", async ({
    page,
}) => {
    await page.setContent(
        '<html lang="en"><title>Fixture</title><main><button></button></main></html>',
    );
    expect((await scan(page, "control"))["button-name"]).toBe(1);
});

test("customer can reach sign-in fields with the keyboard and see validation feedback @a11y", async ({
    page,
}) => {
    await isolate(page);
    await new AuthPage(page).openSignInForm();
    const email = page.locator('input[name="email"]');
    const password = page.locator('input[name="password"]');
    await expect(email).toHaveAccessibleName(/email/i);
    await email.focus();
    await page.keyboard.press("Tab");
    await expect(password).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(email).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("[data-field-error]").first()).toBeVisible();
    await expect(page.locator("[data-field-error]").first()).toContainText(
        /required/i,
    );
    await scan(page, "login");
    if (!compareKnown()) {
        await expect
            .soft(email, "Accessible validation errors")
            .toHaveAccessibleDescription(/required/i, { timeout: 1500 });
    } else {
        const associated = await email.evaluate((input) => {
            const ids = [
                input.getAttribute("aria-describedby"),
                input.getAttribute("aria-errormessage"),
            ]
                .join(" ")
                .split(/\s+/);
            return ids.some((id) =>
                /required/i.test(
                    document.getElementById(id)?.textContent ?? "",
                ),
            );
        });
        if (!associated) check("login", { "email-error-description": 1 });
    }
});

test("catalog, guest cart and checkout address are scanned before submission @a11y", async ({
    page,
}) => {
    const { card, productId } = await catalog(page, matrix[0]);
    await scan(page, "catalog");
    const name = await card.locator("p.wrap-anywhere").innerText();
    const [added] = await page.evaluate(postSimultaneously, {
        path: "api/checkout/cart",
        payload: { product_id: productId, quantity: 1 },
        times: 1,
    });
    expect(added.status).toBe(200);
    const cart = new CartPage(page);
    try {
        await cart.openCart();
        await cart.expectCartQuantity(name, 1);
        await scan(page, "cart");
        await new SimpleProductCheckout(page).openCheckout();
        const first = page.getByRole("textbox", { name: "First Name" });
        await expect(first).toBeVisible();
        await first.focus();
        await page.keyboard.press("Tab");
        await expect(
            page.getByRole("textbox", { name: "Last Name" }),
        ).toBeFocused();
        await scan(page, "checkout");
    } finally {
        await cart.openCart();
        await cart.removeFromCart(name);
        await cart.expectCartEmpty();
    }
});
