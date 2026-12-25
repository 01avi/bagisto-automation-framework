<script setup lang="ts">
import { useStudio } from "./studio.ts";
const { mappings, query, owner, tag, moduleName, mapped, volume, go } =
    useStudio();
</script>
<template>
    <div class="columns">
        <article class="panel">
            <h2>Inventory by module</h2>
            <p>Counts of discovered cases. Tags overlap suites.</p>
            <div class="scroll">
                <table>
                    <thead>
                        <tr>
                            <th>Module</th>
                            <th>Admin</th>
                            <th>Shop</th>
                            <th>Smoke</th>
                            <th>Contract</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="m in volume">
                            <td>
                                <button
                                    class="text"
                                    @click="
                                        moduleName = m.name;
                                        tag = owner = query = '';
                                        go(1);
                                    "
                                >
                                    {{ m.name }}
                                </button>
                            </td>
                            <td
                                v-for="v in m.values"
                                class="heat"
                                :style="{
                                    backgroundColor:
                                        'rgba(50,157,210,' +
                                        (v
                                            ? Math.min(
                                                  0.58,
                                                  0.09 + Math.log(v + 1) * 0.09,
                                              )
                                            : 0) +
                                        ')',
                                }"
                            >
                                {{ v || "—" }}
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </article>
        <article class="panel">
            <h2>Journey mappings</h2>
            <p>Proposed · pending owner approval</p>
            <div class="item" v-for="m in mappings">
                <strong>{{ m.name }}</strong>
                <p>{{ m.owner }} · {{ mapped(m.file) || "Missing" }} mapped</p>
                <code>{{ m.file }}</code>
            </div>
            <h2>Requirements · N/A</h2>
            <p>No approved denominator or historic mapping versions.</p>
            <h2>Source coverage · N/A</h2>
            <p>Application instrumentation unavailable.</p>
        </article>
    </div>
</template>
