<script setup lang="ts">
import { useStudio } from "./studio.ts";
const {
    catalog,
    latest,
    counts,
    mix,
    chart,
    maxTime,
    mapped,
    time,
    duration,
    go,
} = useStudio();
</script>
<template>
    <div class="metrics">
        <article class="panel">
            <small>Discovered cases</small><strong>{{ catalog.length }}</strong>
            <p>{{ mix[0].n }} Admin · {{ mix[1].n }} Shop</p>
        </article>
        <article class="panel">
            <small>Latest pass rate</small
            ><strong class="accent">{{ counts?.rate || "N/A" }}</strong>
            <p>
                {{ counts?.passed ?? "—" }} passed ·
                {{ counts?.failed ?? "—" }} failed
            </p>
        </article>
        <article class="panel">
            <small>Needs review</small
            ><strong>{{
                counts
                    ? counts.flaky +
                      counts.skipped +
                      counts.unexpected +
                      counts.incomplete
                    : "—"
            }}</strong>
            <p>
                {{ counts?.skipped ?? "—" }} skipped ·
                {{ counts?.flaky ?? "—" }} flaky
            </p>
        </article>
        <article class="panel">
            <small>Latest duration</small
            ><strong>{{ latest ? duration(latest) : "—" }}</strong>
            <p>Chromium · 1 worker</p>
        </article>
    </div>
    <div class="columns">
        <article class="panel">
            <div class="row">
                <h2>Execution duration</h2>
                <small>Last {{ chart.length }} · same catalog</small>
            </div>
            <div class="chart" v-if="chart.length">
                <button
                    v-for="r in chart"
                    :key="r.id"
                    @click="go(4, r.id)"
                    :title="r.state + ' · ' + time(r.created)"
                    :class="r.state"
                    :style="{
                        height:
                            Math.max(
                                18,
                                ((r.ended - r.started) / maxTime) * 82,
                            ) + '%',
                    }"
                >
                    <span>{{ duration(r) }}</span>
                </button>
            </div>
            <p v-else>Complete a run to measure duration.</p>
            <div class="legend">
                <span class="passed">● Passed</span
                ><span class="failed">● Failed</span><span>● Other</span>
            </div>
        </article>
        <article class="panel">
            <h2>Test inventory</h2>
            <div class="donutRow">
                <div
                    class="donut"
                    :style="{
                        background:
                            'conic-gradient(var(--blue) ' +
                            (mix[0].n / catalog.length) * 100 +
                            '%, var(--orange) 0)',
                    }"
                >
                    <div>
                        <strong>{{ catalog.length }}</strong
                        ><small>cases</small>
                    </div>
                </div>
                <div class="grow">
                    <div v-for="m in mix" class="row">
                        <span :class="m.name">● {{ m.name }}</span
                        ><b>{{ m.n }}</b>
                    </div>
                </div>
            </div>
            <p>
                {{ mapped("contracts/storefront-api.spec.ts") }}
                optional API contract included in Shop
            </p>
        </article>
    </div>
</template>
