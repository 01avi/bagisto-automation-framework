# E-commerce Automation Framework

[Read the English user guide](bagisto-automation-framework-user-guide/README.md) · [View the PDF](bagisto-automation-framework-user-guide/User-Guide.pdf)

Explore Playwright tests, run selected cases and review results in a local dashboard. This repository includes the automation framework and test suites. The store application and database run separately.

![Dashboard showing a two-test pilot, execution times and recent results](docs/framework-roadmap/previews/phase-8-live.png)

*Snapshot from a local pilot. The pass rate covers the two selected tests. A new profile starts with empty history.*

## 1. Open the dashboard

Install Git and Node.js 24.12.0 with npm. Use a terminal on your computer. These commands were tested in Windows PowerShell.

```powershell
git clone https://github.com/01avi/bagisto-automation-framework.git
cd bagisto-automation-framework
npm run setup
npm start
```

- **First time** — `npm run setup` installs the test dependencies and Chromium. After that, use `npm start` from the project folder.
- **Sign in** — wait for the terminal to print the access codes. Open [http://127.0.0.1:4178](http://127.0.0.1:4178) and enter the **viewer** code. Keep the terminal private.
- **Explore** — open **Test explorer**, choose **Admin**, filter by `@smoke` and expand a file. You can browse the catalog without a store.
- **Stop** — sign out and press **Ctrl+C** in the terminal. Codes change on restart.

## 2. Run a check without a store

Stop the dashboard first. Run these commands one at a time.

```powershell
npm test
npm run test:dashboard
```

The first command checks reporting, scheduling and recovery. The second opens Chromium automatically to check the ten dashboard views, navigation and permissions. Neither command runs store transactions.

## 3. Run one store test

Use an isolated, seeded 2.5 test store. Never run these tests against production. Tests can create products, change inventory or place orders.

**From PowerShell** — for a compatible store already running at `http://127.0.0.1:8000` with the default admin path, enter your test admin credentials when prompted. Use a new terminal in the project folder.

```powershell
$env:E2E_PROFILE = 'local'
$env:E2E_STORE = 'seeded'
$env:APP_URL = 'http://127.0.0.1:8000'
$env:BASE_URL = $env:APP_URL
$account = Get-Credential -Message 'Enter the test admin email and password'
if (-not $account) { throw 'Sign-in cancelled' }
try {
    $env:BAGISTO_ADMIN_EMAIL = $account.UserName
    $env:BAGISTO_ADMIN_PASSWORD = $account.GetNetworkCredential().Password
    npm --prefix packages/Webkul/Admin run test:e2e:headed -- auth.spec.ts --grep "should sign in with valid credentials and reach the dashboard"
} finally {
    Remove-Item Env:BAGISTO_ADMIN_EMAIL, Env:BAGISTO_ADMIN_PASSWORD -ErrorAction SilentlyContinue
    Remove-Variable account
}
```

The browser should sign in and reach the admin dashboard. Open the latest package report with `npm --prefix packages/Webkul/Admin run test:e2e:report`. Direct CLI runs have their own reports and do not populate dashboard history.

**From the dashboard** — live execution requires the separately provisioned Windows pilot on port 8011. A fresh clone cannot provision that pilot. If you have a regular local store, use the PowerShell method above.

1. On the approved pilot host, start its isolated PHP and PostgreSQL services. Supply the pilot admin credentials in the private root `.env` using `BAGISTO_ADMIN_EMAIL` and `BAGISTO_ADMIN_PASSWORD`. Never commit this file.
2. Stop the normal dashboard and run `npm run pilot`. Sign in with the **operator** code. Confirm **Environments → Check connectivity → Reachable**.
3. In **Test explorer**, search for **should sign in with valid credentials and reach the dashboard**. Select only that case.
4. Choose **Review 1 selected → Start run**. Follow **Live terminal**, then open **Test report**. If it fails, inspect **Failure investigation** before using **Rerun failed**.

## Project map

| Folder | Purpose |
| --- | --- |
| [Admin](packages/Webkul/Admin/tests/e2e-pw/) | Authentication, roles, products, sales and configuration |
| [Shop](packages/Webkul/Shop/tests/e2e-pw/) | Search, cart, checkout, orders and optional API contracts |
| [Installer](packages/Webkul/Installer/tests/e2e-pw/) | Guided installation on a separate blank application and database |
| [Shared automation](tests/e2e-pw/) | Configuration, fixtures, test data, helpers and reporting |
| [Dashboard](tools/qa-studio/) | Vue frontend, Node server, SQLite history and Playwright worker |

The dashboard discovers Admin and Shop cases. Installer is separate. Optional API contracts need the corresponding extension and key. Some import tests require access to the store's test storage.

## Troubleshooting

| Symptom | Action |
| --- | --- |
| Start run is disabled | Check your role, selection and pilot status. Standard startup is for discovery. |
| Browser is missing | Run `npm run setup` again. |
| Port 4178 is busy | Stop the previous dashboard before starting another instance. |
| Access code expired | Use the code from the current terminal session. |
| Store is on hold | Inspect interrupted jobs and reset the disposable store before a maintainer clears the hold. |

This is a private, single-host dashboard. Do not expose it on a public network. Keep credentials, browser state, screenshots and traces private. See the [MIT license](LICENSE) for upstream attribution.

