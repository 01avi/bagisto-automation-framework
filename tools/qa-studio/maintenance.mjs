import { createServer } from "node:net";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { snapshot, restore } from "./server/recovery.ts";
process.umask(0o077);
const [mode, path, target] = process.argv.slice(2);
if (
    !path ||
    !["backup", "restore"].includes(mode) ||
    (mode === "backup" && target)
)
    throw Error(
        "Use backup NEW_FOLDER or restore BACKUP_FOLDER [EMPTY_PROFILE]",
    );
const lock = createServer((socket) => socket.destroy());
await new Promise((done, fail) => {
    lock.once("error", () =>
        fail(Error("Stop the dashboard before maintenance")),
    );
    lock.listen(4178, "127.0.0.1", done);
});
try {
    const records =
        mode === "backup"
            ? snapshot(homedir(), resolve(path))
            : restore(resolve(path), target ? resolve(target) : homedir());
    console.log(
        mode,
        "verified",
        records.map((r) => [r.kind, r.rows]),
    );
} finally {
    lock.close();
}
