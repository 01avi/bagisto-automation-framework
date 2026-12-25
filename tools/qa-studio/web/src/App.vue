<script setup lang="ts">
import Icon from "./Icon.vue";
import Overview from "./Overview.vue";
import Explorer from "./Explorer.vue";
import Execution from "./Execution.vue";
import Results from "./Results.vue";
import History from "./History.vue";
import Coverage from "./Coverage.vue";
import Environments from "./Environments.vue";
import { provideStudio } from "./studio.ts";
const {
    theme,
    failedIds,
    pages,
    titles,
    page,
    menu,
    light,
    code,
    problem,
    role,
    busy,
    notice,
    store,
    config,
    hold,
    selection,
    viewer,
    run,
    queued,
    short,
    go,
    login,
    logout,
    prepare,
} = provideStudio();
</script>
<template>
    <div :class="{ light }" class="studio">
        <form v-if="!role" class="signin panel" @submit.prevent="login">
            <div class="brand">
                <b class="logo" aria-hidden="true">B</b>
                <strong>Bagisto <span>Automation Framework</span></strong>
            </div>
            <h1>Open your workspace</h1>
            <p>Enter the access code for your role from the local terminal.</p>
            <label
                >Access code<input
                    type="password"
                    autocomplete="off"
                    v-model.trim="code"
                    required
            /></label>
            <button class="primary" :disabled="busy">
                Sign in <span>→</span>
            </button>
            <p role="alert">{{ problem }}</p>
        </form>
        <template v-else>
            <aside :class="{ open: menu }">
                <div class="brand">
                    <b class="logo" aria-hidden="true">B</b>
                    <strong>Bagisto <span>Automation Framework</span></strong>
                </div>
                <nav>
                    <template v-for="(name, i) in pages" :key="name">
                        <small v-if="[0, 4, 8].includes(i)">{{
                            i === 0
                                ? "Workspace"
                                : i === 4
                                  ? "Insights"
                                  : "System"
                        }}</small>
                        <button
                            :aria-current="page === i ? 'page' : undefined"
                            @click="i === 2 ? prepare() : go(i)"
                        >
                            <Icon :name="name" />{{ titles[i] }}
                            <em v-if="i === 3 && queued.length">{{
                                queued.length
                            }}</em>
                        </button></template
                    >
                </nav>
                <div class="user">
                    <b>{{ role[0].toUpperCase() }}</b>
                    <div>
                        {{ role }}<button @click="logout">Sign out</button>
                    </div>
                </div>
            </aside>
            <section class="workspace">
                <header>
                    <button
                        class="mobile"
                        aria-label="Navigation"
                        @click="menu = !menu"
                    >
                        <Icon name="Menu" /></button
                    ><strong>Bagisto Automation Framework</strong><span>/</span
                    ><span>{{ titles[page] }}</span>
                    <div class="spacer"></div>
                    <code>{{ short(config.revision) }}</code
                    ><button class="pill" @click="go(8)">
                        <i :class="{ ready: store.ready && !hold }"></i> Pilot
                        8011</button
                    ><button aria-label="Change theme" @click="theme">
                        <Icon name="Theme" />
                    </button>
                </header>
                <main>
                    <div class="heading">
                        <div>
                            <p class="eyebrow">
                                Bagisto Automation Framework &nbsp; / &nbsp;
                                {{
                                    page < 4
                                        ? "WORKSPACE"
                                        : page < 8
                                          ? "INSIGHTS"
                                          : "SYSTEM"
                                }}
                            </p>
                            <h1 tabindex="-1">{{ titles[page] }}</h1>
                        </div>
                        <button
                            class="primary"
                            v-if="page === 0 || page === 7"
                            @click="go(1)"
                        >
                            <Icon name="Execution" /> New run
                        </button>
                        <button
                            class="primary"
                            v-if="page === 1"
                            @click="prepare()"
                            :disabled="!selection.length"
                        >
                            Review {{ selection.length }} selected →
                        </button>
                        <button
                            v-if="
                                page >= 3 &&
                                page <= 5 &&
                                run?.state === 'failed' &&
                                failedIds(run).length
                            "
                            :disabled="
                                viewer || run.manifest !== config.manifest
                            "
                            @click="prepare(run)"
                        >
                            Rerun failed ({{ failedIds(run).length }})
                        </button>
                    </div>
                    <p v-if="problem" class="warning" role="alert">
                        {{ problem }}
                    </p>
                    <p v-if="notice" role="status">{{ notice }}</p>
                    <p v-if="hold" class="warning">
                        Store quarantined after interruption. A maintainer must
                        inspect and reset it before another run.
                    </p>
                    <Overview v-if="page === 0" />
                    <Explorer v-if="page === 1" />
                    <Execution v-if="page === 2 || page === 9" />
                    <Results v-if="page >= 3 && page <= 5" />
                    <History v-if="page === 0 || page === 7" />
                    <Coverage v-if="page === 6" />
                    <Environments v-if="page === 8" />
                </main></section
        ></template>
    </div>
</template>
