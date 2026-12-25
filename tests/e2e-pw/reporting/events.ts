import type {
    FullConfig,
    FullResult,
    Reporter,
    Suite,
    TestCase,
    TestResult,
} from "@reporter-types";
import { inventory, load, media, save, type Manifest } from "./manifest.ts";

export default class Events implements Reporter {
    /** Preserve a pending manifest if setup fails before discovery. */
    private readonly record: Manifest = load();

    /** Keep Playwright from injecting a title-printing fallback reporter. */
    printsToStdio() {
        return true;
    }

    /** Capture the unsharded digest or the actual cases selected for execution. */
    onBegin(config: FullConfig, suite: Suite) {
        const tests = suite.allTests();
        if (process.env.QA_DISCOVERY === "1") {
            this.record.inventory = inventory(tests.map((test) => test.id));
        } else {
            if (
                (config.shard?.current ?? 1) !== this.record.index
                || (config.shard?.total ?? 1) !== this.record.total
            )
                this.record.errors++;
            this.record.status = "running";
            this.record.cases = tests.map((test) => ({
                id: test.id,
                expected: test.expectedStatus,
                attempts: [],
            }));
        }
        save(this.record);
    }

    /** Store a count only, since runner errors can contain URLs or secrets. */
    onError() {
        this.record.errors++;
        save(this.record);
    }

    /** Record every attempt without titles, paths, output, request bodies or credentials. */
    onTestEnd(test: TestCase, result: TestResult) {
        const item = this.record.cases.find((row) => row.id === test.id);
        if (!item) this.record.errors++;
        else {
            item.expected = test.expectedStatus;
            item.attempts.push({
                status: result.status,
                retry: result.retry,
                ms: result.duration,
                media: media.filter((name) =>
                    result.attachments.some(
                        (attachment) => attachment.name === name,
                    ),
                ),
            });
        }
        save(this.record);
    }

    /** Leave process exit pending until the parent observes the actual exit code. */
    onEnd(result: FullResult) {
        if (process.env.QA_DISCOVERY !== "1")
            this.record.status = result.status;
        save(this.record);
    }
}
