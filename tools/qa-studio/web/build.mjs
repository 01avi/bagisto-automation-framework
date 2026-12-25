import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { homedir } from "node:os";
const req = createRequire(
    new URL("../../../packages/Webkul/Shop/package.json", import.meta.url),
);
const load = (name) => import(pathToFileURL(req.resolve(name)).href);
const { build } = await load("vite");
const vue = (await load("@vitejs/plugin-vue")).default;
const tailwind = (await load("@tailwindcss/vite")).default;
await build({
    root: import.meta.dirname,
    configFile: false,
    envFile: false,
    publicDir: false,
    plugins: [vue(), tailwind()],
    resolve: { alias: { vue: req.resolve("vue/dist/vue.esm-bundler.js") } },
    build: {
        outDir: join(homedir(), ".bagisto-qa-studio", "web"),
        emptyOutDir: false,
    },
});
