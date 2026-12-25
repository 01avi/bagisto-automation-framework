type Cleanup = () => Promise<void>;

export class ResourceLedger {
    /** Keep compensating actions local to one attempt. */
    private readonly actions: Cleanup[] = [];

    /** Register removal of an owned resource before starting its creation. */
    defer(action: Cleanup): void {
        this.actions.push(action);
    }

    /** Capture the original before a write that could fail after persistence. */
    async change<T>(
        read: () => Promise<T>,
        write: (value: T) => Promise<void>,
        value: T,
    ): Promise<void> {
        const original = await read();

        if (Object.is(original, value)) {
            return;
        }

        this.defer(() => write(original));
        await write(value);
    }

    /** Attempt every restoration in reverse order and surface failures together. */
    async cleanup(): Promise<void> {
        const errors: unknown[] = [];

        while (this.actions.length) {
            const action = this.actions.pop()!;

            try {
                await action();
            } catch (error) {
                errors.push(error);
            }
        }

        if (errors.length) {
            throw new AggregateError(
                errors,
                "Failed to restore test resources",
            );
        }
    }
}
