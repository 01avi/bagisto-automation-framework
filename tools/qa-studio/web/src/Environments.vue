<script setup lang="ts">
import { useStudio } from "./studio.ts";
const { confirmReset, busy, store, config, hold, viewer, admin, time, post } =
    useStudio();
</script>
<template>
    <div class="columns">
        <article class="panel">
            <div class="row">
                <h2>Local pilot · 8011</h2>
                <b :class="store.ready ? 'passed' : 'review'">{{
                    store.ready ? "Reachable" : "Unavailable"
                }}</b>
            </div>
            <p>Probed {{ time(store.at) }}</p>
            <code>{{ config.origin }}</code
            ><code>{{ config.origin }}/admin</code>
            <p>Default channel · seeded PostgreSQL · exclusive lease</p>
            <p>
                Credentials resolved on the host. REST and GraphQL contract
                requires an optional key, disabled in the dashboard.
            </p>
            <button :disabled="viewer || busy" @click="post('probe')">
                Check connectivity
            </button>
            <button v-if="hold && admin" @click="confirmReset">
                Confirm inspected and reset
            </button>
        </article>
        <article class="panel">
            <h2>Target restrictions</h2>
            <div
                class="row item"
                v-for="name in [
                    'Development',
                    'Staging',
                    'Installer',
                    'Production',
                ]"
            >
                {{ name }}
                <span>{{
                    name === "Production" ? "Prohibited" : "No approved profile"
                }}</span>
            </div>
            <p>
                The dashboard does not accept URLs, credentials or arbitrary
                commands.
            </p>
        </article>
    </div>
</template>
