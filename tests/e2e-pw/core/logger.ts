import { FoundationError } from "./errors.ts";
import type { Suite } from "../config/profiles.ts";

/** Log only the event, suite and error category, never inputs or exception text. */
export function logPreflight(suite: Suite, error?: unknown): void {
    const event = {
        suite,
        status: error === undefined ? "ready" : "rejected",
        code:
            error instanceof FoundationError
                ? error.code
                : error === undefined
                  ? undefined
                  : "unknown",
    };

    console.error(`[e2e-pw] ${JSON.stringify(event)}`);
}
