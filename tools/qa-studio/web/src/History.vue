<script setup lang="ts">
import { useStudio } from "./studio.ts";
const {
    active,
    stats,
    page,
    jobs,
    ci,
    historyQuery,
    latest,
    tracked,
    surface,
    health,
    time,
    duration,
    short,
    go,
} = useStudio();
</script>
<template>
    <article class="panel">
        <div class="row">
            <h2>
                {{ page === 0 ? "Recent runs" : "Local runs" }}
            </h2>
            <button v-if="page === 0" @click="go(7)">View history →</button
            ><input
                v-else
                v-model="historyQuery"
                aria-label="Filter history"
                placeholder="Revision, tag, browser, state…"
            />
        </div>
        <div class="scroll">
            <table>
                <thead>
                    <tr>
                        <th>Run</th>
                        <th>Result</th>
                        <th>Scope</th>
                        <th>Pass rate</th>
                        <th>Flaky</th>
                        <th>Duration</th>
                        <th>Started</th>
                    </tr>
                </thead>
                <tbody>
                    <tr
                        v-for="r in page === 0 ? jobs.slice(0, 5) : tracked"
                        :key="r.id"
                    >
                        <td>
                            <button
                                class="text"
                                @click="
                                    go(active.includes(r.state) ? 3 : 4, r.id)
                                "
                            >
                                #{{ short(r.id) }}
                            </button>
                        </td>
                        <td>
                            <span :class="['status', r.state]"
                                >● {{ r.state }}</span
                            >
                        </td>
                        <td>
                            {{ surface(r) }} ·
                            {{ r.selection.length }}
                        </td>
                        <td>{{ stats(r).rate }}</td>
                        <td>{{ stats(r).flaky }}</td>
                        <td>{{ duration(r) }}</td>
                        <td>{{ time(r.created) }}</td>
                    </tr>
                </tbody>
            </table>
        </div>
        <p v-if="!jobs.length">No run history. Select tests to start.</p>
    </article>
    <article v-if="page === 0" class="panel">
        <h2>Latest module health</h2>
        <div v-if="latest" class="legend">
            <span v-for="item in health"
                >{{ item.name }} · {{ item.rate }}</span
            >
        </div>
        <p v-else>Awaiting first execution.</p>
    </article>
    <article class="panel" v-else>
        <h2>Imported GitHub Actions runs</h2>
        <p v-if="!ci.length">
            No imported manifests. Use the Phase 7 importer on this host.
        </p>
        <p v-for="r in ci">
            Repository {{ r.repository }} · #{{ r.run }} / {{ r.generation }} ·
            {{ short(r.revision) }} · {{ r.ok ? "passed" : "blocked" }} ·
            {{ r.received }}/{{ r.expected }} jobs ·
            {{ r.counts.passed }} passed · {{ r.counts.failed }} failed ·
            {{ r.counts.flaky }} flaky
        </p>
    </article>
</template>
