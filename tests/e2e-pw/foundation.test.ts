import assert from "node:assert/strict";
import test from "node:test";
import { readProfile, assertLaunch } from "./config/profiles.ts";
import { suiteDefaults } from "./config/defaults.ts";
import { FoundationError } from "./core/errors.ts";
import { logPreflight } from "./core/logger.ts";

const local = { APP_URL: "http://127.0.0.1:8000/" };
const blank = {
    APP_URL: "http://localhost:8001",
    E2E_STORE: "blank",
    INSTALLER_DB_DATABASE: "bagisto_installer",
    INSTALLER_DB_HOST: "127.0.0.1",
    INSTALLER_DB_CONNECTION: "pgsql",
    INSTALLER_DB_PORT: "5434",
    INSTALLER_DB_USERNAME: "installer",
    INSTALLER_DB_PASSWORD: "SYNTHETIC_MARKER",
};

test("local APP_URL precedence and BASE_URL fallback survive normalization", () => {
    assert.equal(
        readProfile({ ...local, BASE_URL: "http://localhost" }).baseUrl,
        "http://127.0.0.1:8000",
    );
    assert.equal(
        readProfile({ BASE_URL: local.APP_URL, HEADED: "yes" }).headed,
        true,
    );
    assert.equal(readProfile(local).timezone, "UTC");
});

test("managed conflicts, production, unknown channels and unsupported paths fail closed", () => {
    for (const override of [
        { E2E_PROFILE: "local", BASE_URL: "http://localhost" },
        { APP_ENV: "production" },
        { E2E_PROFILE: "other" },
        { APP_ADMIN_URL: "staff" },
        { E2E_STORE: "other" },
        { E2E_CHANNEL: "unknown" },
        { APP_TIMEZONE: "Invalid/Zone" },
        { HEADED: "maybe" },
        { APP_URL: "" },
        { APP_URL: "https://example.test" },
        { APP_URL: "http://localhost.evil.test" },
        { APP_URL: "http://localhost:8000/other" },
        { APP_URL: "http://localhost/?token=SYNTHETIC_MARKER" },
        { APP_URL: "http://user:SYNTHETIC_MARKER@localhost" },
    ]) {
        assert.throws(
            () => readProfile({ ...local, ...override }),
            FoundationError,
        );
    }
});

test("Installer requires a dedicated blank profile and database", () => {
    assertLaunch("Admin", local);
    assertLaunch("Shop", local);
    assertLaunch("Installer", blank);
    assert.throws(() => assertLaunch("Installer", local), FoundationError);
    assert.throws(() => assertLaunch("Shop", blank), FoundationError);
    assert.throws(
        () => assertLaunch("Admin", { ...blank, E2E_STORE: "seeded" }),
        FoundationError,
    );

    for (const override of [
        { INSTALLER_DB_DATABASE: "bagisto_qa" },
        { INSTALLER_DB_HOST: "example.test" },
        { INSTALLER_DB_PORT: "5433" },
        { INSTALLER_DB_PORT: "65536" },
        { INSTALLER_DB_PASSWORD: "" },
        { INSTALLER_DB_CONNECTION: "unknown" },
    ]) {
        assert.throws(
            () => assertLaunch("Installer", { ...blank, ...override }),
            FoundationError,
        );
    }
});

test("CI profiles admit the three existing database jobs", () => {
    const ci = { CI: "true", APP_URL: "http://localhost" };
    assertLaunch("Admin", ci);
    assertLaunch("Shop", ci);

    for (const connection of ["mysql", "mariadb", "pgsql"]) {
        assertLaunch("Installer", {
            ...blank,
            ...ci,
            INSTALLER_DB_CONNECTION: connection,
            INSTALLER_DB_DATABASE: "bagisto",
        });
    }
});

test("suite defaults isolate output and retain timeouts and evidence", () => {
    const profile = readProfile(local);
    const admin = suiteDefaults("Admin", profile);
    const shop = suiteDefaults("Shop", profile);
    const installer = suiteDefaults("Installer", profile);

    assert.deepEqual(
        [admin.timeout, shop.timeout, installer.timeout],
        [60000, 240000, 300000],
    );
    assert.equal(shop.globalTimeout, 7200000);
    assert.equal(installer.use.actionTimeout, undefined);
    assert.equal(admin.use.trace, "retain-on-failure");
    assert.equal(admin.workers, 1);
    assert.equal(admin.retries, 0);
    assert.equal(admin.forbidOnly, !!process.env.CI);
    assert.notEqual(admin.outputDir, suiteDefaults("Admin", profile).outputDir);
    assert.equal(
        admin.reporter[1][1].outputFolder,
        "./playwright-report/" + admin.metadata.run,
    );
});

test("HTML output overrides cannot make two runs clear the same folder", () => {
    for (const key of [
        "PLAYWRIGHT_HTML_OUTPUT_DIR",
        "PLAYWRIGHT_HTML_REPORT",
    ]) {
        try {
            process.env[key] = "shared";
            assert.throws(
                () => suiteDefaults("Admin", readProfile(local)),
                FoundationError,
            );
        } finally {
            delete process.env[key];
        }
    }
});

test("workers share the parent output directory and reject unsafe paths", () => {
    const profile = readProfile(local);
    const parent = suiteDefaults("Shop", profile);

    try {
        process.env.TEST_WORKER_INDEX = "0";
        process.env.BAGISTO_E2E_RUN_ID = parent.metadata.run;
        assert.equal(
            suiteDefaults("Shop", profile).outputDir,
            parent.outputDir,
        );
        process.env.BAGISTO_E2E_RUN_ID = "../../outside";
        assert.throws(() => suiteDefaults("Shop", profile), FoundationError);
    } finally {
        delete process.env.TEST_WORKER_INDEX;
        delete process.env.BAGISTO_E2E_RUN_ID;
    }
});

test("rejected credentials and unknown exceptions never reach diagnostics", (t) => {
    const lines: string[] = [];
    t.mock.method(console, "error", (line: string) => lines.push(line));
    const marker = blank.INSTALLER_DB_PASSWORD;

    try {
        readProfile({ APP_URL: "http://user:" + marker + "@localhost" });
        assert.fail("Accepted credentials");
    } catch (error) {
        assert.ok(error instanceof FoundationError);
        assert.ok(!error.message.includes(marker));
        logPreflight("Admin", error);
    }

    logPreflight("Installer", new Error(marker));
    assert.equal(lines.length, 2);
    assert.match(lines[0], /origin/);
    assert.match(lines[1], /unknown/);
    assert.ok(!lines.join("").includes(marker));
});
