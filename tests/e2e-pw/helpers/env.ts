import { readProfile } from "../config/profiles.ts";

export interface E2eEnv extends ReturnType<typeof readProfile> {
    adminEmail: string;
    adminPassword: string;
}

/** Resolve local seed credentials only after validating the target. */
function optional(name: string, defaultValue: string): string {
    return process.env[name]?.trim() || defaultValue;
}

/** Keep credentials outside Playwright metadata and output paths. */
export function readEnv(): E2eEnv {
    return {
        ...readProfile(process.env),
        adminEmail: optional("BAGISTO_ADMIN_EMAIL", "admin@example.com"),
        adminPassword: optional("BAGISTO_ADMIN_PASSWORD", "admin123"),
    };
}
