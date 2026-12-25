import {
    computed,
    ref,
    onMounted,
    watch,
    nextTick,
    inject,
    provide,
    type InjectionKey,
} from "vue";
import {
    active,
    stats,
    failedIds,
    defaults,
    outcome,
    type Run,
    type Entry,
} from "../../contracts/run.ts";
function setup() {
    const mappings = [
        {
            name: "Published SKU → cart → checkout summary",
            owner: "Shop QA",
            file: "contracts/cart.spec.ts",
        },
        {
            name: "Product → order",
            owner: "Commerce QA",
            file: "journeys/product-order.spec.ts",
        },
        {
            name: "REST and GraphQL product agreement",
            owner: "API QA",
            file: "contracts/storefront-api.spec.ts",
        },
    ];
    function confirmReset() {
        if (
            confirm(
                "Confirm the disposable store has been inspected and reset, with no remaining workers.",
            )
        )
            post("release", { confirmed: true });
    }
    function theme() {
        light.value = !light.value;
        localStorage.light = String(light.value);
    }

    const pages = [
        "Overview",
        "Explorer",
        "Execution",
        "Live",
        "Report",
        "Investigation",
        "Coverage",
        "History",
        "Environments",
        "Settings",
    ];
    const titles = [
        "Overview",
        "Test explorer",
        "Execution center",
        "Live terminal",
        "Test report",
        "Failure investigation",
        "Coverage map",
        "Execution history",
        "Environments",
        "Framework settings",
    ];
    const page = ref(0),
        menu = ref(false),
        light = ref(localStorage.light === "true"),
        code = ref(""),
        problem = ref(""),
        role = ref(""),
        busy = ref(false),
        notice = ref("");
    const catalog = ref<Entry[]>([]),
        store = ref<any>({}),
        config = ref<any>({}),
        jobs = ref<Run[]>([]),
        ci = ref<any[]>([]),
        audit = ref<any[]>([]),
        hold = ref(false);
    const selection = ref<string[]>([]),
        query = ref(""),
        owner = ref(""),
        tag = ref(""),
        filter = ref(""),
        moduleName = ref(""),
        historyQuery = ref("");
    const selected = ref(""),
        events = ref<any[]>([]),
        connection = ref(""),
        now = ref(Date.now()),
        parent = ref(""),
        options = ref({ ...defaults }),
        prefs = ref({ ...defaults });
    const viewer = computed(() => role.value === "viewer"),
        admin = computed(() => role.value === "maintainer");
    const run = computed(
        () => jobs.value.find((j) => j.id === selected.value) || jobs.value[0],
    );
    const latest = computed(() => jobs.value[0]);
    const queued = computed(() =>
        jobs.value.filter((r) => active.includes(r.state)),
    );
    const tags = computed(() =>
        [...new Set(catalog.value.flatMap((e) => e.tags))].sort(),
    );
    const modules = computed(() =>
        [...new Set(catalog.value.map((e) => e.module))].sort(),
    );
    const hits = computed(() =>
        catalog.value.filter(
            (c) =>
                (!owner.value || c.owner === owner.value) &&
                (!tag.value || c.tags.includes(tag.value)) &&
                (!moduleName.value || c.module === moduleName.value) &&
                [c.file, ...c.path]
                    .join(" ")
                    .toLowerCase()
                    .includes(query.value.toLowerCase()),
        ),
    );
    const tree = computed(() =>
        Object.groupBy(hits.value, (c) => c.owner + " / " + c.module),
    );
    const chosen = computed(() =>
        catalog.value.filter((c) => selection.value.includes(c.id)),
    );
    const tracked = computed(() =>
        jobs.value.filter((r) =>
            [
                r.id,
                r.revision,
                r.state,
                "pilot-8011 chromium",
                ...r.selection.flatMap((c) => [c.owner, c.module, ...c.tags]),
            ]
                .join(" ")
                .toLowerCase()
                .includes(historyQuery.value.toLowerCase()),
        ),
    );
    const failures = computed(
        () =>
            run.value?.attempts.filter((a) =>
                ["failed", "unexpected", "interrupted"].includes(outcome(a)),
            ) || [],
    );
    const counts = computed(() => latest.value && stats(latest.value));
    const mix = computed(() =>
        ["Admin", "Shop"].map((name) => ({
            name,
            n: catalog.value.filter((c) => c.owner === name).length,
        })),
    );
    const chart = computed(() =>
        jobs.value
            .filter((j) => j.ended && j.manifest === config.value.manifest)
            .slice(0, 14)
            .reverse(),
    );
    const maxTime = computed(() =>
        Math.max(1, ...chart.value.map((r) => r.ended - r.started)),
    );
    const fileGroups = (list: Entry[]) => Object.groupBy(list, (c) => c.file);
    const surface = (r: Run) =>
        [...new Set(r.selection.map((c) => c.owner))].join(" + ");
    const attemptsFor = (id: string) =>
        run.value?.attempts.filter((a) => a.id === id) || [];
    const mapped = (file: string) =>
        catalog.value.filter((c) => c.owner === "Shop" && c.file === file)
            .length;
    const lines = computed(() =>
        events.value.filter((e) =>
            e.message.toLowerCase().includes(filter.value.toLowerCase()),
        ),
    );
    const health = computed(() => {
        const r = latest.value;
        if (!r) return [];
        return Object.entries(
            Object.groupBy(r.selection, (c) => c.owner + " / " + c.module),
        ).map(([name, selection = []]) => ({
            name,
            rate: stats({
                ...r,
                selection,
                attempts: r.attempts.filter((a) =>
                    selection.some((c) => c.id === a.id),
                ),
            }).rate,
        }));
    });
    const volume = computed(() =>
        modules.value.map((m) => {
            const list = catalog.value.filter((c) => c.module === m);
            return {
                name: m,
                values: [
                    list.filter((c) => c.owner === "Admin").length,
                    list.filter((c) => c.owner === "Shop").length,
                    list.filter((c) => c.tags.includes("@smoke")).length,
                    list.filter((c) => c.tags.includes("@contract")).length,
                ],
            };
        }),
    );
    const time = (t: number) => (t ? new Date(t).toLocaleString() : "—");
    const duration = (r: Run) =>
        r.started
            ? (((r.ended || now.value) - r.started) / 1000).toFixed(1) + "s"
            : "—";
    const short = (s: string) => s.slice(0, 8);
    const title = (c: Entry) => c.path.join(" › ");
    const entry = (id: string) => run.value?.selection.find((c) => c.id === id);
    const link = (c: Entry) =>
        c.owner + "/tests/e2e-pw/tests/" + c.file + ":" + c.line;
    let stream: EventSource | undefined;
    let key = crypto.randomUUID();
    function go(p: number, id?: string) {
        if (id) selected.value = id;
        page.value = p;
        menu.value = false;
        problem.value = "";
        notice.value = "";
        nextTick(() => {
            document.querySelector("h1")?.focus();
            window.scrollTo(0, 0);
        });
    }
    async function api(path: string, body?: any) {
        const res = await fetch(
            "/api/" + path,
            body === undefined
                ? {}
                : {
                      method: "POST",
                      headers: {
                          "Content-Type": "application/json",
                          "X-Studio": "1",
                      },
                      body: JSON.stringify(body),
                  },
        );
        const data = await res.json();
        if (!res.ok) {
            if (res.status === 401) role.value = "";
            throw Error(data);
        }
        return data;
    }
    async function guard(fn: () => Promise<void>) {
        if (busy.value) return;
        busy.value = true;
        problem.value = "";
        notice.value = "";
        try {
            await fn();
        } catch (e) {
            problem.value = (e as Error).message;
        } finally {
            busy.value = false;
        }
    }
    async function refresh() {
        const s = await api("state");
        jobs.value = s.jobs;
        ci.value = s.ci;
        hold.value = s.hold;
        store.value = s.store;
        audit.value = s.audit;
        return s;
    }
    async function init() {
        const c = await api("catalog");
        config.value = c;
        catalog.value = c.catalog;
        const s = await refresh();
        options.value = { ...s.settings };
        prefs.value = { ...s.settings };
        role.value = c.role;
    }
    function login() {
        guard(async () => {
            const value = code.value;
            code.value = "";
            await api("login", { code: value });
            await init();
        });
    }
    function logout() {
        guard(async () => {
            await api("logout", {});
            location.reload();
        });
    }
    function toggle(list: Entry[]) {
        const ids = list.map((c) => c.id);
        selection.value = ids.every((i) => selection.value.includes(i))
            ? selection.value.filter((i) => !ids.includes(i))
            : [...new Set([...selection.value, ...ids])];
    }
    function prepare(r?: Run) {
        parent.value = r?.id || "";
        if (r) {
            selection.value = failedIds(r);
            options.value = { ...r.options };
        }
        go(2);
    }
    function start() {
        if (
            selection.value.length > 10 &&
            !confirm(
                "Start " +
                    selection.value.length +
                    " cases on the disposable pilot?",
            )
        )
            return;
        guard(async () => {
            const id = await api("runs", {
                key,
                manifest: config.value.manifest,
                ids: selection.value,
                options: options.value,
                parent: parent.value,
                environment: "pilot-8011",
                browser: "chromium",
            });
            key = crypto.randomUUID();
            parent.value = "";
            await refresh();
            go(3, id);
        });
    }
    function post(path: string, body: any = {}) {
        if (
            path === "cancel" &&
            !confirm(
                "Stop this run? An interrupted store may require inspection.",
            )
        )
            return;
        guard(async () => {
            await api(path, body);
            const s = await refresh();
            if (path === "settings") options.value = { ...s.settings };
            notice.value =
                path === "probe"
                    ? "Connectivity check complete"
                    : "Change recorded";
        });
    }
    watch(
        [selection, options, parent],
        () => {
            key = crypto.randomUUID();
        },
        { deep: true },
    );
    watch([page, () => run.value?.id, role], () => {
        stream?.close();
        events.value = [];
        if (page.value !== 3 || !run.value || !role.value) return;
        connection.value = "Connecting";
        const s = (stream = new EventSource(
            "/api/events/" + run.value.id + "?after=0",
        ));
        s.onopen = () => (connection.value = "Connected");
        s.onerror = () => (connection.value = "Reconnecting");
        s.onmessage = (e) => {
            const v = JSON.parse(e.data);
            if (v.seq > (events.value.at(-1)?.seq || 0)) events.value.push(v);
            if (
                !active.includes(v.message) &&
                [
                    "passed",
                    "review",
                    "cancelled",
                    "failed",
                    "blocked",
                    "interrupted",
                ].includes(v.message)
            ) {
                s.close();
                connection.value = "Complete";
                refresh().catch(() => {});
            }
        };
    });
    onMounted(async () => {
        try {
            await init();
        } catch (e) {
            if ((e as Error).message !== "Sign in required")
                problem.value = (e as Error).message;
        }
        setInterval(() => {
            now.value = Date.now();
        }, 1000);
        setInterval(() => {
            if (role.value && !busy.value)
                refresh().catch(() => {
                    problem.value = "Connection lost. Retrying…";
                });
        }, 4000);
    });
    return {
        catalog,
        run,
        latest,
        counts,
        mix,
        chart,
        maxTime,
        mapped,
        time,
        duration,
        title,
        go,
        code,
        selection,
        query,
        owner,
        tag,
        moduleName,
        selected,
        tags,
        modules,
        hits,
        tree,
        fileGroups,
        link,
        toggle,
        page,
        busy,
        store,
        audit,
        hold,
        parent,
        options,
        prefs,
        viewer,
        admin,
        chosen,
        start,
        post,
        active,
        stats,
        outcome,
        pages,
        role,
        jobs,
        filter,
        connection,
        now,
        failures,
        attemptsFor,
        lines,
        short,
        entry,
        ci,
        historyQuery,
        tracked,
        surface,
        health,
        mappings,
        volume,
        confirmReset,
        config,
        theme,
        failedIds,
        titles,
        menu,
        light,
        problem,
        notice,
        queued,
        login,
        logout,
        prepare,
    };
}
const key: InjectionKey<ReturnType<typeof setup>> = Symbol("studio");
export function provideStudio() {
    const state = setup();
    provide(key, state);
    return state;
}
export function useStudio() {
    const state = inject(key);
    if (!state) throw Error("Workspace missing");
    return state;
}
