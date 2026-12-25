<script setup lang="ts">
import { useStudio } from "./studio.ts";
const {
    selection,
    query,
    owner,
    tag,
    moduleName,
    tags,
    modules,
    hits,
    tree,
    fileGroups,
    title,
    link,
    toggle,
} = useStudio();
</script>
<template>
    <div class="panel">
        <div class="controls">
            <input
                class="grow"
                aria-label="Search tests"
                placeholder="Search by title or file…"
                v-model="query"
            /><select aria-label="Suite" v-model="owner">
                <option value="">All suites</option>
                <option>Admin</option>
                <option>Shop</option></select
            ><select aria-label="Module" v-model="moduleName">
                <option value="">All modules</option>
                <option v-for="m in modules">
                    {{ m }}
                </option></select
            ><select aria-label="Tag" v-model="tag">
                <option value="">All tags</option>
                <option v-for="t in tags">{{ t }}</option>
            </select>
        </div>
        <div class="row">
            <span
                >{{ hits.length }} results ·
                {{ selection.length }} selected</span
            ><button
                :disabled="!hits.length || hits.length > 100"
                @click="toggle(hits)"
            >
                Toggle results</button
            ><button @click="selection = []">Clear</button>
        </div>
        <p>
            Seeded pilot required. Select up to 100 cases. The optional
            storefront API contract skips without a key.
        </p>
        <details
            v-for="(list, name) in tree"
            :key="name"
            :open="hits.length <= 25"
        >
            <summary>
                {{ name }} <em>{{ list.length }}</em>
            </summary>
            <details
                class="indent"
                v-for="(cases, file) in fileGroups(list)"
                :key="file"
                :open="hits.length <= 25"
            >
                <summary>{{ file }} · {{ cases.length }}</summary>
                <label class="case" v-for="c in cases" :key="c.id"
                    ><input
                        type="checkbox"
                        :value="c.id"
                        v-model="selection"
                    /><span
                        >{{ title(c)
                        }}<code
                            >{{ link(c) }} · {{ c.tags.join(" ") }}</code
                        ></span
                    ></label
                >
            </details>
        </details>
    </div>
</template>
