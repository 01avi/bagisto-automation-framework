const messages = {
    profile: "Select the local or ci profile and a local or testing app.",
    origin: "Set APP_URL or BASE_URL to an approved loopback origin.",
    conflict: "APP_URL and BASE_URL must agree in managed runs.",
    admin: "The existing page objects require APP_ADMIN_URL=admin.",
    timezone: "Use a valid IANA APP_TIMEZONE.",
    channel: "Only the default channel is provisioned.",
    capability:
        "Use a seeded store for Admin and Shop or a blank store for Installer.",
    installer: "Installer requires an explicit isolated database on loopback.",
    headed: "HEADED must be a boolean flag.",
    report: "Playwright report overrides would bypass per-run isolation.",
};

export type ErrorCode = keyof typeof messages;

export class FoundationError extends Error {
    /** Identify the failure without retaining untrusted configuration. */
    readonly code: ErrorCode;

    /** Expose only reviewed diagnostics to the CLI. */
    constructor(code: ErrorCode) {
        super(`[e2e-pw:${code}] ${messages[code]}`);
        this.name = "FoundationError";
        this.code = code;
    }
}
