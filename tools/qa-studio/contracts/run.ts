export type Owner = "Admin" | "Shop";
export type Entry = {
    id: string;
    owner: Owner;
    file: string;
    path: string[];
    line: number;
    tags: string[];
    module: string;
    expected: string;
};
export type Options = {
    workers: number;
    retries: number;
    headed: boolean;
    timeout: number;
    retention: number;
};
export type Attempt = {
    id: string;
    retry: number;
    status: string;
    expected: string;
    ms: number;
    category: string;
    media: string[];
    line: number;
};
export type Run = {
    evidencePresent?: boolean;
    id: string;
    key: string;
    actor: string;
    parent: string;
    manifest: string;
    revision: string;
    created: number;
    started: number;
    ended: number;
    state: string;
    options: Options;
    selection: Entry[];
    attempts: Attempt[];
};
export const defaults: Options = {
    workers: 1,
    retries: 0,
    headed: false,
    timeout: 240,
    retention: 7,
};
export const active = ["queued", "starting", "running", "cancelling"];
export function check(ok: unknown, message = "Invalid request"): asserts ok {
    if (!ok) throw new Error(message);
}
export function fields(body: object, keys: string[]) {
    check(body && Object.keys(body).sort().join("|") === keys.sort().join("|"));
}
export function options(value: Options) {
    fields(value, Object.keys(defaults));
    check(
        value.workers === 1 &&
            typeof value.headed === "boolean" &&
            [0, 1, 2].includes(value.retries) &&
            [30, 60, 120, 240].includes(value.timeout) &&
            [1, 3, 7].includes(value.retention),
    );
    return value;
}
export function outcome(a: Attempt) {
    if (a.status === "skipped" || a.status === "interrupted") return a.status;
    if (a.status === "timedOut") return "failed";
    if (a.status !== a.expected)
        return a.status === "passed" ? "unexpected" : "failed";
    if (a.status === "failed") return "expected";
    return a.retry ? "flaky" : "passed";
}
export function stats(r: Run) {
    const last = new Map(r.attempts.map((a) => [a.id, a]));
    const outcomes = [...last.values()].map(outcome);
    const count = (name: string) => outcomes.filter((v) => v === name).length;
    const passed = count("passed") + count("flaky"),
        failed = count("failed");
    return {
        passed,
        failed,
        flaky: count("flaky"),
        skipped: count("skipped"),
        expected: count("expected"),
        unexpected: count("unexpected"),
        incomplete: r.selection.length - last.size + count("interrupted"),
        rate:
            passed + failed
                ? Math.round((100 * passed) / (passed + failed)) + "%"
                : "N/A",
        done: last.size,
    };
}
export function failedIds(r: Run) {
    return [...new Map(r.attempts.map((a) => [a.id, a])).values()]
        .filter((a) => outcome(a) === "failed")
        .map((a) => a.id);
}
export function select(catalog: Entry[], ids: string[]) {
    check(
        Array.isArray(ids) &&
            ids.length > 0 &&
            ids.length <= 100 &&
            new Set(ids).size === ids.length,
    );
    const selected = catalog.filter((c) => ids.includes(c.id));
    check(selected.length === ids.length, "Unknown case");
    return selected;
}
