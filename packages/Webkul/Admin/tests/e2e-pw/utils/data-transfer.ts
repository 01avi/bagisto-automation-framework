import fs from "fs";
import path from "path";
import { APP_ROOT_PATH, DATA_PATH } from "./paths";

export type ImportType = "products" | "customers" | "tax_rates";

export type ImportAction = "append" | "delete";

export type ValidationStrategy = "skip-errors" | "stop-on-errors";

export type ImageSource = "url" | "upload" | "directory";

export interface ImportOptions {
    type: ImportType;

    file?: string;

    action?: ImportAction;

    validationStrategy?: ValidationStrategy;

    allowedErrors?: string | number;

    fieldSeparator?: string;

    processInQueue?: boolean;

    imageSource?: ImageSource;

    imagesZip?: string;

    imagesDirectory?: string;
}

export const IMPORT_TIMEOUT = 180 * 1000;

export const dataFilePath = (fileName: string) =>
    path.isAbsolute(fileName)
        ? fileName
        : path.join(DATA_PATH, "data-transfer", fileName);

const storage =
    process.env.LARAVEL_STORAGE_PATH ||
    (APP_ROOT_PATH && path.join(APP_ROOT_PATH, "storage"));

export const SERVER_IMPORT_PATH =
    storage && path.isAbsolute(storage)
        ? path.join(storage, "app", "import")
        : "";

export const canStageServerImages = () =>
    !!SERVER_IMPORT_PATH && fs.existsSync(path.dirname(SERVER_IMPORT_PATH));

const PIXEL_PNG = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
);

const staged = new Map<string, string[]>();

/** Accept only one child of the import directory or staging folder. */
function childPath(parent: string, name: string) {
    const target = path.resolve(parent, name);

    if (
        !parent ||
        path.dirname(target) !== parent ||
        path.basename(target) !== name
    ) {
        throw new Error("Invalid import fixture path");
    }

    return target;
}

export const stageServerImages = (directory: string, fileNames: string[]) => {
    const target = childPath(SERVER_IMPORT_PATH, directory);
    const files = fileNames.map((name) => childPath(target, name));

    fs.mkdirSync(SERVER_IMPORT_PATH, { recursive: true });
    fs.mkdirSync(target);
    const owned: string[] = [];
    staged.set(target, owned);

    try {
        for (const file of files) {
            fs.writeFileSync(file, PIXEL_PNG, { flag: "wx" });
            owned.push(file);
        }
    } catch (error) {
        removeServerImages(directory);
        throw error;
    }
};

export const removeServerImages = (directory: string) => {
    const target = childPath(SERVER_IMPORT_PATH, directory);
    const files = staged.get(target);

    if (!files) return;

    for (const file of files) fs.rmSync(file, { force: true });
    fs.rmdirSync(target);
    staged.delete(target);
};
