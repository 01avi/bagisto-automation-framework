import type {
    Reporter,
    Suite,
    FullConfig,
    TestCase,
    TestResult,
    FullResult,
} from "@reporter";
import { relative } from "node:path";
import { appendFileSync } from "node:fs";
/** Append a structured event without forwarding runner output. */
function emit(type: string, data: unknown) {
    appendFileSync(
        process.env.STUDIO_EVENTS!,
        JSON.stringify({ type, data }) + "\n",
    );
}
export default class StudioReporter implements Reporter {
    /** Suppress fallback output from the default reporter. */
    printsToStdio() {
        return true;
    }
    /** Refuse any expansion of the frozen selection before tests start. */
    onBegin(config: FullConfig, suite: Suite) {
        const cases = suite.allTests().map((t) => {
            const [, project, , ...path] = t.titlePath();
            const file = relative(config.rootDir, t.location.file).replaceAll(
                "\\",
                "/",
            );
            const owner = process.env.STUDIO_SUITE;
            if (
                project !== "chromium" ||
                file.startsWith("..") ||
                path.some((p) => /[\r\n›]/.test(p))
            )
                process.exit(73);
            return {
                id: owner + "-" + t.id,
                owner,
                file,
                path,
                line: t.location.line,
                tags: t.tags,
                expected: t.expectedStatus,
                module: file.split("/")[0].replace(".spec.ts", ""),
            };
        });
        if (
            process.env.STUDIO_IDS &&
            JSON.stringify(cases.map((c) => c.id).sort()) !==
                process.env.STUDIO_IDS
        )
            process.exit(72);
        emit("selection", cases);
    }
    /** Identify the case and retry before fixture setup. */
    onTestBegin(t: TestCase, result: TestResult) {
        emit("begin", {
            id: process.env.STUDIO_SUITE + "-" + t.id,
            retry: result.retry,
        });
    }
    /** Retain only bounded diagnostics and evidence types. */
    onTestEnd(t: TestCase, result: TestResult) {
        const msg = result.error?.message || "";
        const category =
            result.status === "timedOut"
                ? "Timeout"
                : !result.error
                  ? ""
                  : /expect\(|assert/i.test(msg)
                    ? "Assertion mismatch"
                    : /timeout/i.test(msg)
                      ? "Action timeout"
                      : /net::|ECONN/i.test(msg)
                        ? "Connectivity"
                        : "Test or fixture error";
        emit("attempt", {
            id: process.env.STUDIO_SUITE + "-" + t.id,
            retry: result.retry,
            status: result.status,
            expected: t.expectedStatus,
            ms: result.duration,
            category,
            line:
                result.error?.location?.file === t.location.file
                    ? result.error.location.line
                    : t.location.line,
            media: [
                ...new Set(
                    result.attachments
                        .map((a) => a.name)
                        .filter((n) =>
                            ["trace", "video", "screenshot"].includes(n),
                        ),
                ),
            ],
        });
    }
    /** Mark infrastructure errors without persisting potentially sensitive messages. */
    onError() {
        emit("error", null);
    }
    /** Report completion independently of the CLI exit status. */
    onEnd(r: FullResult) {
        emit("end", r.status);
    }
}
