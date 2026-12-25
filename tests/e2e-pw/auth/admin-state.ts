import type { BrowserContext } from "@runner-types";

type Snapshot = Awaited<ReturnType<BrowserContext["storageState"]>>;

export class AdminState {
    /** Keep one privileged snapshot inside the owning Playwright worker. */
    private entry?: { key: string; state: Snapshot; expires: number };

    /** Provide a controllable clock for expiry checks. */
    private readonly now: () => number;

    /** Use wall time unless an isolated verification supplies a clock. */
    constructor(now = Date.now) {
        this.now = now;
    }

    /** Discard expired or mismatched snapshots before context creation. */
    read(key: string, now = this.now()): Snapshot | undefined {
        if (
            !this.entry
            || this.entry.key !== key
            || now >= this.entry.expires
        ) {
            this.clear();
            return;
        }

        return structuredClone(this.entry.state);
    }

    /** Bound reuse to fifteen minutes even when the server cookie lasts longer. */
    save(key: string, state: Snapshot, now = this.now()): void {
        this.entry = { key, state, expires: now + 15 * 60 * 1000 };
    }

    /** Forget credentials on logout, forced refresh or worker teardown. */
    clear(): void {
        this.entry = undefined;
    }
}
