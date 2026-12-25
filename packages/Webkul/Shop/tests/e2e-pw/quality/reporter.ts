import type {
    FullConfig,
    FullResult,
    Reporter,
    TestCase,
    TestResult,
} from "@playwright/test/reporter";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compareKnown } from "./review.ts";

/** Group failures without persisting page content, headers or stack traces. */
export function failure(result: Pick<TestResult, "status" | "errors">) {
    if (result.status === "passed" || result.status === "skipped")
        return result.status;
    if (result.status === "interrupted") return "cancelled";
    const message = result.errors.map((error) => error.message).join(" ");
    if (/toHaveScreenshot|snapshot/i.test(message)) return "visual";
    if (
        /accessibility violations|accessible validation errors|toHaveAccessibleDescription/i.test(
            message,
        )
    )
        return "accessibility";
    if (/net::|ECONN|browserType.launch/.test(message)) return "infrastructure";
    if (result.status === "timedOut" || /timeout/i.test(message))
        return "timeout";
    return /expect\(/.test(message) ? "assertion" : "unclassified";
}

/** Compare outcomes within one stable project and title, ignoring cancelled work. */
export function unstableCases(attempts: { id: string; status: string }[]) {
    const passed = new Set<string>();
    const failed = new Set<string>();
    for (const { id, status } of attempts) {
        if (status === "passed") passed.add(id);
        if (status === "failed" || status === "timedOut") failed.add(id);
    }
    return [...passed].filter((id) => failed.has(id));
}

export default class QualityReporter implements Reporter {
    /** Store individual attempts with stable project and case identities. */
    private readonly attempts: {
        id: string;
        status: string;
        category: string;
        duration: number;
        repeat: number;
        retry: number;
    }[] = [];

    /** Retain run metadata with the configured artifact directory. */
    private config!: FullConfig;

    /** Capture effective worker settings including command-line overrides. */
    onBegin(config: FullConfig) {
        this.config = config;
    }

    /** Separate repeats from retries without counting either as a new case. */
    onTestEnd(test: TestCase, result: TestResult) {
        this.attempts.push({
            id: test.titlePath().filter(Boolean).join(" / "),
            status: result.status,
            category: failure(result),
            duration: result.duration,
            repeat: test.repeatEachIndex,
            retry: result.retry,
        });
    }

    /** Report mixed pass and failure outcomes and wall time per executed attempt. */
    onEnd(result: FullResult) {
        const executed = this.attempts.filter(
            (row) => !["skipped", "interrupted"].includes(row.status),
        );
        const unstable = unstableCases(executed);
        const summary = {
            workers: this.config.workers,
            accessibilityMode: compareKnown() ? "compare-known" : "strict",
            status: result.status,
            wallMs: result.duration,
            msPerAttempt: executed.length
                ? result.duration / executed.length
                : null,
            unstable,
            attempts: this.attempts,
        };
        const dir = this.config.projects[0].outputDir;
        mkdirSync(dir, { recursive: true });
        writeFileSync(
            join(dir, "quality.json"),
            JSON.stringify(summary, null, 2),
        );
        console.log(
            `Quality run ${this.config.metadata.run}: ${unstable.length} mixed outcomes`,
        );
    }
}
