<script setup lang="ts">
import { useStudio } from "./studio.ts";
const {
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
    time,
    title,
    link,
    go,
    start,
    post,
} = useStudio();
</script>
<template>
    <div class="columns">
        <article class="panel">
            <h2>
                {{ page === 2 ? "Run configuration" : "Execution defaults" }}
            </h2>
            <fieldset
                v-for="o in [page === 2 ? options : prefs]"
                :disabled="page === 9 ? !admin : viewer"
            >
                <label
                    >Environment<select disabled>
                        <option>Local pilot 8011 · default channel</option>
                    </select></label
                >
                <label
                    >Browser<select disabled>
                        <option>Chromium</option>
                    </select></label
                >
                <label
                    >Display<select v-model="o.headed">
                        <option :value="false">Headless</option>
                        <option :value="true">Headed</option>
                    </select></label
                >
                <label
                    >Workers<select disabled>
                        <option>1 · exclusive store</option>
                    </select></label
                >
                <label
                    >Retries<select v-model.number="o.retries">
                        <option v-for="v in [0, 1, 2]" :value="v">
                            {{ v }}
                        </option>
                    </select></label
                >
                <label
                    >Case timeout<select v-model.number="o.timeout">
                        <option v-for="v in [30, 60, 120, 240]" :value="v">
                            {{ v }} seconds
                        </option>
                    </select></label
                >
                <label
                    >Private evidence<select v-model.number="o.retention">
                        <option v-for="v in [1, 3, 7]" :value="v">
                            {{ v }} days
                        </option>
                    </select></label
                >
            </fieldset>
            <p v-if="viewer">Viewer access · execution is disabled.</p>
            <template v-if="page === 2"
                ><p>
                    Tests can change catalog, orders and customer data. Only the
                    disposable store is eligible.
                </p>
                <p v-if="!store.ready">
                    Pilot unavailable. Check Environments before launching.
                </p>
                <button
                    class="primary"
                    :disabled="
                        busy ||
                        viewer ||
                        hold ||
                        !store.ready ||
                        !chosen.length ||
                        chosen.length > 100
                    "
                    @click="start"
                >
                    Start run · {{ chosen.length }}
                    {{ chosen.length === 1 ? "case" : "cases" }}
                </button></template
            >
            <template v-else
                ><p>
                    {{
                        admin
                            ? "Changes apply to future launches."
                            : "Only maintainers can edit defaults."
                    }}
                </p>
                <button
                    class="primary"
                    :disabled="!admin || busy"
                    @click="post('settings', prefs)"
                >
                    Save defaults
                </button></template
            >
        </article>
        <article class="panel" v-if="page === 2">
            <div class="row">
                <h2>
                    {{ parent ? "Failed cases" : "Selection" }}
                </h2>
                <button @click="go(1)">Edit</button>
            </div>
            <p v-if="!chosen.length">Choose tests in the explorer first.</p>
            <p v-if="chosen.length > 100" class="warning">
                Reduce selection to 100 cases.
            </p>
            <p v-for="c in chosen" class="item">
                {{ title(c) }}<code>{{ link(c) }}</code>
            </p>
        </article>
        <article class="panel" v-else>
            <h2>Reporting policy</h2>
            <p>Structured events · 180 days of history</p>
            <p>GitHub Actions · manual manifest import</p>
            <p>External notifications disabled · no destinations approved</p>
            <h2>Recent activity</h2>
            <p v-for="a in audit" class="item">
                {{ a.actor }} · {{ a.operation }}<code>{{ time(a.at) }}</code>
            </p>
        </article>
    </div>
</template>
