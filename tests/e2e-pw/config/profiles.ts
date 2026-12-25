import { FoundationError } from "../core/errors.ts";

export type Suite = "Admin" | "Shop" | "Installer";

type Variables = Readonly<Record<string, string | undefined>>;

const origins = {
    local: [
        "http://127.0.0.1:8000",
        "http://localhost:8000",
        "http://localhost",
        "http://127.0.0.1:8001",
        "http://localhost:8001",
        "http://127.0.0.1:8010",
        "http://127.0.0.1:8011",
    ],
    ci: ["http://localhost"],
};

/** Normalize trailing slashes without accepting credentials or paths. */
function origin(value: string): string {
    return value.trim().replace(/\/+$/, "");
}

/** Preserve legacy local URL precedence and require managed launch inputs to agree. */
export function readProfile(vars: Variables) {
    const name = vars.E2E_PROFILE ?? (vars.CI ? "ci" : "local");

    if (
        (name !== "local" && name !== "ci")
        || !["local", "testing"].includes(vars.APP_ENV ?? "local")
    ) {
        throw new FoundationError("profile");
    }

    const app = origin(vars.APP_URL ?? "");
    const base = origin(vars.BASE_URL ?? "");
    const baseUrl = app || base;

    const managed = Boolean(vars.E2E_PROFILE || vars.CI);
    const conflictingUrls = Boolean(app && base && app !== base);

    if (managed && conflictingUrls) {
        throw new FoundationError("conflict");
    }

    if (!origins[name].includes(baseUrl)) {
        throw new FoundationError("origin");
    }

    if ((vars.APP_ADMIN_URL ?? "admin") !== "admin") {
        throw new FoundationError("admin");
    }

    if ((vars.E2E_CHANNEL ?? "default") !== "default") {
        throw new FoundationError("channel");
    }

    const timezone = vars.APP_TIMEZONE?.trim() || "UTC";

    try {
        new Intl.DateTimeFormat("en", { timeZone: timezone });
    } catch {
        throw new FoundationError("timezone");
    }

    const flag = vars.HEADED?.trim().toLowerCase() || "false";

    if (!["1", "true", "yes", "on", "0", "false", "no", "off"].includes(flag)) {
        throw new FoundationError("headed");
    }

    const capability = vars.E2E_STORE ?? "seeded";

    if (capability !== "seeded" && capability !== "blank") {
        throw new FoundationError("capability");
    }

    return {
        name,
        baseUrl,
        timezone,
        headed: ["1", "true", "yes", "on"].includes(flag),
        capability,
    };
}

/** Run only on execution so listing Installer cases never needs a second database. */
export function assertLaunch(suite: Suite, vars: Variables): void {
    const profile = readProfile(vars);
    const installer = suite === "Installer";
    const blankPort = profile.baseUrl.endsWith(":8001");

    if (
        installer !== (profile.capability === "blank")
        || (profile.name === "local" && installer !== blankPort)
    ) {
        throw new FoundationError("capability");
    }

    if (!installer) {
        return;
    }

    const port = vars.INSTALLER_DB_PORT ?? "";

    if (
        vars.INSTALLER_DB_HOST !== "127.0.0.1"
        || !["mysql", "mariadb", "pgsql"].includes(
            vars.INSTALLER_DB_CONNECTION ?? "",
        )
        || !/^[1-9]\d{0,4}$/.test(port)
        || Number(port) > 65535
        || !vars.INSTALLER_DB_USERNAME?.trim()
        || !vars.INSTALLER_DB_PASSWORD
        || vars.INSTALLER_DB_DATABASE
            !== (profile.name === "ci" ? "bagisto" : "bagisto_installer")
        || (profile.name === "local" && ["3306", "5432", "5433"].includes(port))
    ) {
        throw new FoundationError("installer");
    }
}
