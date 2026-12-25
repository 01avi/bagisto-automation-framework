import {
    day,
    inventory,
    key,
    media,
    plan,
    retention,
    statuses,
    type Identity,
    type Manifest,
    type Slot,
} from "./manifest.ts";

/** The pinned Shop extension contract is optional in the standard unkeyed CI job. */
const optionalStorefront = "2bf94585004caaddd760-d3fe49a1af0c25312ec0";

/** Check every value used in aggregate arithmetic and reject arbitrary report content. */
function valid(record: Manifest, identity: Identity, slot: Slot, now: number) {
    return (
        record.version === 1
        && Object.entries(identity).every(
            ([field, value]) => record[field as keyof Identity] === value,
        )
        && Object.entries(slot).every(
            ([field, value]) => record[field as keyof Slot] === value,
        )
        && Number.isSafeInteger(record.started)
        && record.started <= now + 60000
        && record.started > now - retention.reports * day
        && typeof record.inventory === "string"
        && (record.inventory === "" || /^[a-f0-9]{64}$/.test(record.inventory))
        && [
            "setup",
            "running",
            "passed",
            "failed",
            "timedout",
            "interrupted",
        ].includes(record.status)
        && (record.exit === null || Number.isSafeInteger(record.exit))
        && Number.isSafeInteger(record.errors)
        && record.errors >= 0
        && Array.isArray(record.cases)
        && record.cases.length <= 10000
        && record.cases.every(
            (item) =>
                item
                && typeof item.id === "string"
                && /^[a-f0-9]{20}-[a-f0-9]{20}$/.test(item.id)
                && statuses.includes(item.expected)
                && Array.isArray(item.attempts)
                && item.attempts.length <= 100
                && item.attempts.every(
                    (attempt, index) =>
                        attempt
                        && attempt.retry === index
                        && statuses.includes(attempt.status)
                        && Number.isSafeInteger(attempt.ms)
                        && attempt.ms >= 0
                        && attempt.ms <= day
                        && Array.isArray(attempt.media)
                        && attempt.media.length <= media.length
                        && attempt.media.every((name) => media.includes(name)),
                ),
        )
    );
}

/** Count final outcomes once and track retry cost separately from case counts. */
function totals() {
    return {
        cases: 0,
        attempts: 0,
        passed: 0,
        expectedFailures: 0,
        failed: 0,
        unexpectedPasses: 0,
        flaky: 0,
        skipped: 0,
        allowedSkips: 0,
        unfinished: 0,
        attemptMs: 0,
        screenshot: 0,
        trace: 0,
        video: 0,
    };
}

/** Compare the complete plan with immutable per-job evidence, including failed runs. */
export function merge(
    identity: Identity,
    files: unknown[],
    now = Date.now(),
    expected = plan(),
) {
    const issues = new Set<string>();
    const records = new Map<string, Manifest>();
    const slots = new Map(expected.map((slot) => [key(slot), slot]));
    const groups = new Map<string, { digest: string; ids: Set<string> }>();
    const counts = totals();
    const shards = [];
    for (const input of files) {
        const record = input as Manifest;
        const slot =
            record
            && typeof record.suite === "string"
            && typeof record.database === "string"
            && typeof record.locale === "string"
            && Number.isInteger(record.index)
            && Number.isInteger(record.total)
                ? slots.get(key(record))
                : undefined;
        if (!slot || !valid(record, identity, slot, now)) {
            issues.add("invalid-or-expired-manifest");
            continue;
        }
        const name = key(slot);
        if (records.has(name)) issues.add("duplicate:" + name);
        else records.set(name, record);
    }
    for (const slot of expected) {
        const name = key(slot);
        const record = records.get(name);
        if (!record) {
            issues.add("missing:" + name);
            continue;
        }
        if (
            record.status !== "passed"
            || record.exit !== 0
            || record.errors > 0
            || !record.cases.length
        )
            issues.add("incomplete-or-failed:" + name);
        const groupId = [slot.suite, slot.database, slot.locale].join("-");
        const group = groups.get(groupId) ?? {
            digest: record.inventory,
            ids: new Set<string>(),
        };
        groups.set(groupId, group);
        if (group.digest !== record.inventory)
            issues.add("inventory-conflict:" + groupId);
        const row = totals();
        for (const item of record.cases) {
            if (group.ids.has(item.id)) issues.add("duplicate-case:" + groupId);
            group.ids.add(item.id);
            row.cases++;
            for (const attempt of item.attempts) {
                row.attempts++;
                row.attemptMs += attempt.ms;
                for (const type of attempt.media) row[type]++;
            }
            const last = item.attempts.at(-1)?.status;
            if (!last || last === "interrupted") row.unfinished++;
            else if (last === "skipped") {
                row.skipped++;
                if (
                    slot.suite === "Shop"
                    && item.id === optionalStorefront
                    && item.expected === "skipped"
                    && item.attempts.length === 1
                )
                    row.allowedSkips++;
            } else if (last === "passed" && item.expected !== "passed")
                row.unexpectedPasses++;
            else if (last !== item.expected || last === "timedOut")
                row.failed++;
            else if (item.attempts.length > 1) row.flaky++;
            else if (last === "failed") row.expectedFailures++;
            else row.passed++;
        }
        if (row.skipped !== row.allowedSkips)
            issues.add("unexpected-skip:" + name);
        if (row.failed || row.unexpectedPasses || row.unfinished || row.flaky)
            issues.add("outcomes:" + name);
        for (const field of Object.keys(row) as (keyof typeof row)[])
            counts[field] += row[field];
        shards.push({
            name,
            status: record.status,
            exit: record.exit,
            counts: row,
        });
    }
    for (const [groupId, group] of groups) {
        if (group.digest !== inventory([...group.ids]))
            issues.add("inventory-mismatch:" + groupId);
    }
    const started = Math.min(
        now,
        ...Array.from(records.values(), (record) => record.started),
    );
    return {
        ...identity,
        version: 1,
        started,
        expected: expected.length,
        received: records.size,
        ok: !issues.size,
        issues: [...issues].sort(),
        counts,
        shards,
    };
}

/** Build a safe Markdown summary exclusively from checked values and fixed labels. */
export function markdown(result: ReturnType<typeof merge>) {
    const c = result.counts;
    return [
        "## Bagisto Playwright · " + (result.ok ? "Passed" : "Blocked"),
        "",
        `${result.received}/${result.expected} jobs · ${c.cases} case executions · ${c.attempts} attempts`,
        "",
        "| Passed | Expected failures | Failed | Unexpected passes | Flaky | Skipped | Unfinished |",
        "|---|---|---|---|---|---|---|",
        `| ${c.passed} | ${c.expectedFailures} | ${c.failed} | ${c.unexpectedPasses} | ${c.flaky} | ${c.skipped} | ${c.unfinished} |`,
        "",
        ...result.issues.map((issue) => "- " + issue),
        "",
    ].join("\n");
}
