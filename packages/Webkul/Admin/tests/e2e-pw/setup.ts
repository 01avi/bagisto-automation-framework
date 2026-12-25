import { test as base, expect } from "@playwright/test";
import {
    createActors,
    type EditorPage,
} from "../../../../../tests/e2e-pw/fixtures/actors.ts";
import { loginAsAdmin } from "./utils/admin";
import { env } from "./utils/env";

export type AdminPage = EditorPage;
export type ShopPage = EditorPage;

const actors = createActors(base, expect, {
    login: loginAsAdmin,
    baseUrl: env.baseUrl,
    adminEmail: env.adminEmail,
    resetGrids: true,
});

export const withTinymce = actors.withTinymce;
export { expect };
export const test = actors.test;
