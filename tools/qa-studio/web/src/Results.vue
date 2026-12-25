<script setup lang="ts">
import { useStudio } from "./studio.ts";
const {
    active,
    stats,
    outcome,
    pages,
    page,
    busy,
    jobs,
    filter,
    selected,
    connection,
    now,
    viewer,
    run,
    failures,
    attemptsFor,
    lines,
    time,
    duration,
    short,
    title,
    entry,
    link,
    go,
    post,
} = useStudio();
</script>
<template>
    <section v-if="!run" class="panel">
        No execution yet.
        <button @click="go(1)">Choose cases</button>
    </section>
    <template v-else
        ><article class="panel">
            <div class="controls">
                <select aria-label="Run" v-model="selected">
                    <option value="">Latest</option>
                    <option v-for="r in jobs" :value="r.id">
                        {{ short(r.id) }} · {{ r.state }}
                    </option></select
                ><b :class="run.state">{{ run.state }}</b
                ><span
                    >{{ duration(run) }} · {{ stats(run).done }} /
                    {{ run.selection.length }} cases</span
                >
                <div class="spacer"></div>
                <button
                    v-for="i in [3, 4, 5]"
                    :disabled="i === page"
                    @click="go(i, run.id)"
                >
                    {{ pages[i] }}
                </button>
            </div>
            <p>
                Chromium · Pilot 8011 ·
                {{ short(run.revision) }} · {{ time(run.created) }} ·
                {{ run.actor }}
            </p>
            <button v-if="run.parent" @click="go(4, run.parent)">
                Parent run {{ short(run.parent) }}
            </button>
            <progress
                :value="stats(run).done"
                :max="run.selection.length"
            ></progress>
            <div class="legend">
                <span v-for="(n, k) in stats(run)" v-show="k !== 'done'"
                    >{{ k }} {{ n }}</span
                >
            </div>
        </article>
        <article class="panel" v-if="page === 3">
            <div class="controls">
                <h2>Runner events</h2>
                <span>{{ connection }}</span
                ><input
                    v-model="filter"
                    aria-label="Filter log"
                    placeholder="Filter events"
                /><button
                    v-if="active.includes(run.state)"
                    class="danger"
                    :disabled="viewer || busy || run.state === 'cancelling'"
                    @click="post('cancel', { id: run.id })"
                >
                    Stop run
                </button>
            </div>
            <div class="terminal" role="log" tabindex="0">
                <div v-for="e in lines" :key="e.seq">
                    <span
                        >{{ new Date(e.at).toLocaleTimeString() }} ·
                        {{ e.seq }}</span
                    >
                    {{ e.message }}
                </div>
            </div>
            <p>
                Structured Playwright events only. Raw process output is
                withheld.
            </p>
        </article>
        <article class="panel" v-if="page === 4">
            <h2>Cases and attempts</h2>
            <div v-for="c in run.selection" class="item">
                <b>{{ title(c) }}</b
                ><code>{{ link(c) }} · {{ c.module }}</code>
                <p v-if="!attemptsFor(c.id).length">No completed attempt</p>
                <div class="row" v-for="a in attemptsFor(c.id)">
                    <span
                        >Attempt {{ a.retry + 1 }} · expected
                        {{ a.expected }}</span
                    ><b :class="outcome(a)">{{ a.status }} · {{ outcome(a) }}</b
                    ><span>{{ a.ms }} ms</span>
                </div>
            </div>
            <p>
                Local reports use structured results. Private CI HTML stays in
                GitHub Actions. Allure is disabled.
            </p>
        </article>
        <article class="panel" v-if="page === 5">
            <h2>Failure evidence</h2>
            <p v-if="!failures.length">
                No failed attempts recorded. For blocked and interrupted runs,
                inspect the terminal and verify store readiness.
            </p>
            <div class="item" v-for="a in failures">
                <h3>{{ a.category || a.status }}</h3>
                <p>{{ entry(a.id)?.path.join(" › ") }}</p>
                <code
                    >{{ entry(a.id)?.file }}:{{ a.line }} · attempt
                    {{ a.retry + 1 }} · expected {{ a.expected }} · received
                    {{ a.status }}</code
                >
                <div class="legend">
                    <span v-for="name in ['screenshot', 'video', 'trace']"
                        >{{ name }} ·
                        {{
                            !a.media.includes(name)
                                ? "absent"
                                : run.ended &&
                                    now - run.ended >
                                        run.options.retention * 86400000
                                  ? "expired"
                                  : run.evidencePresent
                                    ? "private"
                                    : "unavailable"
                        }}</span
                    >
                </div>
            </div>
            <p>
                Raw messages, stack traces and media may contain credentials.
                Inspect private files on the host using this run ID.
            </p>
            <code>{{ run.id }}</code>
        </article></template
    >
</template>
