# Bagisto Automation Framework user guide

[View PDF](User-Guide.pdf) · [Download the offline guide](https://raw.githubusercontent.com/01avi/bagisto-automation-framework/main/bagisto-automation-framework-user-guide/Open-Guide.html) · [Framework home](../README.md)

Read this guide on GitHub or save **Open-Guide.html** and open it in Chrome or Edge. The offline file includes all 12 screenshots. Search for a button, click an image to zoom or use **Print / PDF** to save a copy. You only need Node.js if you want to run the framework.

Use the dashboard to find Playwright tests, run selected cases on a test store and review the results. This guide follows one Admin sign-in test from selection to its final report.

![One selected test passed. The dashboard found 998 tests in the catalog.](screenshots/overview.png)

*One selected test passed. The dashboard found 998 tests in the catalog.*

### Where should I start?

- [Install and open the dashboard](#install-and-open-the-dashboard)
- [Sign in and choose a role](#sign-in-and-choose-a-role)
- [Connect the test store](#connect-the-test-store)
- [Read the dashboard](#read-the-dashboard)
- [Select 1 to 100 tests](#select-1-to-100-tests)
- [Configure and start a run](#configure-and-start-a-run)
- [Watch or stop a run](#watch-or-stop-a-run)
- [Read a test report](#read-a-test-report)
- [Investigate and rerun failures](#investigate-and-rerun-failures)
- [Compare coverage and history](#compare-coverage-and-history)
- [Change the defaults](#change-the-defaults)
- [Run a test from PowerShell](#run-a-test-from-powershell)
- [Why is Start run disabled?](#why-is-start-run-disabled)

### How a run works

At startup, Playwright lists the Admin and Shop tests. When you select tests and click **Start run**, the server checks your access and puts the run in a queue. A worker checks the store and the selected tests, then opens Chromium. The dashboard shows events as they arrive and saves the results.

Admin and Shop use the same store. For example, a product created in Admin must be available on the right channel before a shopper can find it. Tests can change products, stock and orders. Use a test store that you can reset. Never run these tests on a production store.

## Install and open the dashboard

### Start with the standalone repository

Install Git and Node.js 24.12.0 with npm. Open Windows PowerShell in the folder where you want to keep the project. Run these commands one at a time.

```powershell
git --version
node -v
npm -v
git clone https://github.com/01avi/bagisto-automation-framework.git
cd bagisto-automation-framework
npm run setup
npm start
```

Run **npm run setup** once to install the packages and Chromium. Next time, open PowerShell in the repository folder and run **npm start**. Wait for the terminal to show the test count and access codes.

> This opens the dashboard in browse mode. You can explore the tests without a store. To run a test, use an approved pilot or the command line.

### If you have the full Bagisto project

Skip this section if you cloned the standalone repository above. In a full checkout that includes tools/qa-studio, open PowerShell in the project root. If you have not installed the test packages yet, run these commands first.

```powershell
npm install --prefix packages/Webkul/Admin --ignore-scripts --no-package-lock --no-audit --no-fund
npm install --prefix packages/Webkul/Shop --ignore-scripts --no-package-lock --no-audit --no-fund
packages/Webkul/Shop/node_modules/.bin/playwright.cmd install chromium
```

Start the dashboard from that same folder.

```powershell
node tools/qa-studio/start.mjs
```

## Sign in and choose a role

Open [the local dashboard](http://127.0.0.1:4178) on the computer running the dashboard. Copy the code for your role from the private terminal. Paste it into **Access code** and click **Sign in**. Keep your store password separate.

![The sign-in screen asks for a role code from the terminal.](screenshots/sign-in.png)

*The sign-in screen asks for a role code from the terminal.*

**Viewer** — Browse tests, filter results and read reports.

**Operator** — Check the store, start tests and stop runs started by the Operator role.

**Maintainer** — Use the Operator controls, stop runs from either role, save defaults and release a hold after checking the store.

**Sign out** — End your browser session. A running job continues until it finishes or someone stops it.

Sessions last eight hours. Restarting the dashboard creates new codes. To change roles, sign out and sign in with the right code. Keep the terminal private and do not share screenshots of codes.

## Connect the test store

Click **Pilot 8011** in the header or open **Environments**. The pilot is a separate local store with sample data. The dashboard only supports the approved Windows pilot on port 8011. The environment list stays locked even when the store is ready.

![Check the last check time and look for Reachable.](screenshots/environment.png)

*Check the last check time and look for Reachable.*

### Start the approved pilot

A fresh clone includes the tests and dashboard. Your team must supply the pilot launcher, store and database. If you have a regular local store, use the command line example below.

1. Wait for active runs to finish. Stop the dashboard with Ctrl+C in its terminal.

2. Check with the host owner that the store uses test accounts and isolated payments and email. Set BAGISTO_ADMIN_EMAIL and BAGISTO_ADMIN_PASSWORD in the private .env file at the project root. Never commit it.

3. If the pilot is already running, skip the next commands. On a configured Windows host, check that PostgreSQL is ready on port 5433 and start the private launcher.

```powershell
$pilot = Join-Path $env:LOCALAPPDATA 'BagistoQA/test-framework/quality6/local-quality.ps1'
if (!(Test-Path $pilot)) { throw 'Host pilot launcher missing' }
pg_isready -h 127.0.0.1 -p 5433
if ($LASTEXITCODE) { throw 'Pilot database unavailable' }
pwsh -NoProfile -File $pilot
if ($LASTEXITCODE) { throw 'Pilot startup failed' }
```

4. In the standalone repository, run **npm run pilot**. In the full project, use the command below instead. Start only one dashboard.

```powershell
node tools/qa-studio/start.mjs --pilot
```

5. Sign in as Operator. Open **Environments** and click **Check connectivity**. The server checks the local process and the store response. If you see **Reachable**, check for any warning about a hold before you start.

> Changing a URL cannot approve a store. Development and staging have no approved profiles. Keep the dashboard on your computer and off public networks.

## Read the dashboard

**New run** — Open Test explorer. This button does not start any tests.

**Pilot 8011** — Open Environments. The light turns green when the store is ready and no hold is active.

**Change theme** — Switch between light and dark mode. The browser saves your choice.

**Navigation** — On small screens, use the menu button to show or hide the sidebar.

**Discovered cases** — The example shows 462 Admin tests and 536 Shop tests. Shop includes an optional API test. Your count may change.

**Latest pass rate** — Read the result for the latest run. A pass rate of 100% can mean that just one selected case passed.

**Needs review** — Check flaky, skipped, unexpected and incomplete results. Failed cases have their own count.

**Execution duration** — Click a bar to open a report. The chart shows up to 14 finished runs for the same test catalog.

**View history** — Open the run list. Click a run ID to see the live terminal for an active run or the report for a finished run.

**Latest module health** — See how each module in the latest run performed.

## Select 1 to 100 tests

### Try one Admin sign-in test

1. Click **New run** or open **Test explorer**. Click **Clear** to remove any earlier selection.

2. Choose Admin under Suite. Set Module and Tag to All. Paste this title into the search box.

```text
should sign in with valid credentials and reach the dashboard
```

3. Expand Admin / auth and auth.spec.ts. Check the file and line number, then tick the box next to the test.

4. Click **Review 1 selected** to open Execution center.

![One matching test is selected. The Review button is at the top right.](screenshots/explorer.png)

*One matching test is selected. The Review button is at the top right.*

### Select a group of tests

**Search** — Type part of a title or file name. Combine Suite, Module and Tag filters. Choose @smoke to find smoke tests.

**Toggle results** — Select all visible matches. If all are already selected, click again to remove them. The button works only when there are 1 to 100 matches.

**Clear** — Remove all selected cases, including those hidden by filters. Reset the search and filters separately.

**Review selected** — Check the total across all filters. Changing a filter keeps the tests you already selected.

For example, select 40 cases, change the filter and add 60 different cases. Look for **100 selected**. If the total is higher, untick extra cases. For more than 100 tests, split them into separate runs.

## Configure and start a run

![Check the selected case on the right and the run options on the left.](screenshots/execution.png)

*Check the selected case on the right and the run options on the left.*

**Edit** — Return to Test explorer to change your selection.

**Environment, Browser and Workers** — The dashboard uses Local pilot 8011, Chromium and one worker. These settings are fixed.

**Display** — Headless runs in the background. Headed opens a browser on the host computer.

**Retries** — Choose 0, 1 or 2 extra attempts. Start with 0 so you can see the first result.

**Case timeout** — Allow 30, 60, 120 or 240 seconds for each test.

**Private evidence** — Keep local files for 1, 3 or 7 days. Only people with access to the host can open them.

**Start run** — Submit the selected tests. For more than 10 cases, review the confirmation and accept or cancel. Smaller selections start without a prompt.

The queue can hold four active or waiting jobs in total. The worker runs one job at a time. Live terminal opens when the server accepts your request.

> Check the store before repeating any test that creates orders or changes stock. A retry can repeat those actions.

## Watch or stop a run

![The worker checks the selected tests before it starts Chromium.](screenshots/live.png)

*The worker checks the selected tests before it starts Chromium.*

**Latest or Run** — Follow the newest job or choose a specific run ID from the list.

**Live, Report and Investigation** — Switch between the event log, results and failure details for the same run.

**Filter events** — Type a word such as passed or auth to find matching messages. Clear the box to see all events.

**Stop run** — Confirm to cancel a waiting job or ask the active worker to stop. The store may need a check before the next run.

**Queued** means the job is waiting. **Starting** means the worker is checking the store and test list. **Running** means the worker has started execution. If you lose the connection, open the same run in Execution history before submitting another job.

![The final events show that attempt 1 passed and the job finished.](screenshots/terminal.png)

*The final events show that attempt 1 passed and the job finished.*

> Stopping a run does not undo changes to the store. Follow the recovery steps below if you see a hold.

## Read a test report

![The selected sign-in test passed on its first attempt.](screenshots/report.png)

*The selected sign-in test passed on its first attempt.*

Open **Cases and attempts**. Check the title, source file, line, expected result, actual result and duration. The full job also includes setup and checks, so it can take longer than the test itself.

**Passed and flaky** — A case that passes on retry counts as both passed and flaky. Count it only once.

**Failed** — The last attempt timed out or failed when it should have passed. Open Investigation.

**Expected and unexpected** — A known failure that fails as planned is expected. If it passes instead, the result is unexpected.

**Skipped and incomplete** — A skipped test did not run. A missing or interrupted attempt can leave a case incomplete.

**Pass rate** — Divide passed cases by passed plus failed cases. For example, 8 passed, 2 failed and 1 skipped gives 80%. With no passed or failed cases, the rate is N/A.

Local reports show structured results. Private CI reports stay in GitHub Actions. Allure is disabled.

## Investigate and rerun failures

![An earlier run of the sign-in test failed. The successful report above is from a different run.](screenshots/failure.png)

*An earlier run of the sign-in test failed. The successful report above is from a different run.*

1. Open the failed run and click **Investigation**. Read the failure category, file, line and expected and actual results. An earlier failed attempt can still appear after a retry passes.

2. Check the screenshot, video and trace labels. **Private** means you need access to the host. **Absent** means the runner did not record it. **Expired** means the storage period ended. **Unavailable** means the file cannot be accessed.

3. If you have permission, find the run ID under %USERPROFILE%\.bagisto-qa-studio\evidence on the host. Keep raw traces, cookies and credentials private.

4. Check the store before repeating an action. **Rerun failed** loads the cases whose last attempt failed and restores the previous options. Review the list and click **Start run**.

5. Use **Parent run** to open the original report. If the test catalog changed, make a new selection in Test explorer.

A blocked or cancelled job may have no failed assertion. Check the last event in Live terminal.

## Compare coverage and history

![Each cell shows the number of tests in a module. Click a module to explore its tests.](screenshots/coverage.png)

*Each cell shows the number of tests in a module. Click a module to explore its tests.*

Clicking a module opens Test explorer with that module selected. It clears the earlier search, suite and tag filters. Smoke and Contract tags can overlap with Admin and Shop. Adding all columns will count some tests twice.

The map shows which tests exist. It cannot tell you how much application code they exercise. The proposed customer journeys still need review. Requirements and source coverage show N/A because the required data is missing.

![Compare the run ID, result, selected cases, pass rate and duration.](screenshots/history.png)

*Compare the run ID, result, selected cases, pass rate and duration.*

Use **Filter history** to search by run ID, revision, status, module, suite, tag or browser. Open a run ID to see its details. The GitHub Actions section shows results imported by a team member. Local runs appear separately.

## Change the defaults

![Maintainers can save defaults and check recent activity.](screenshots/settings.png)

*Maintainers can save defaults and check recent activity.*

Open **Framework settings**. Choose the display, retries, timeout and evidence period, then click **Save defaults**. Only a Maintainer can save changes. Check the options in Execution center before your next run. A running job keeps its original settings.

The initial defaults are Headless, one worker, zero retries, 240 seconds per case and seven days of evidence. Local run history lasts 180 days. Notifications are disabled. Recent activity shows who took an action by role and when.

## Run a test from PowerShell

### Use a regular local test store

This standalone example uses a separate Bagisto 2.5 test store with sample data, the default admin path and port 8000. Check that the address belongs to your disposable store. Do not use the same store for a dashboard run at the same time.

Open a new PowerShell window in the repository root. Run this example and enter your test admin email and password when prompted.

```powershell
$env:E2E_PROFILE = 'local'
$env:E2E_STORE = 'seeded'
$env:APP_URL = 'http://127.0.0.1:8000'
$env:BASE_URL = $env:APP_URL
$account = Get-Credential -Message 'Test admin email and password'
if (!$account) { throw 'Cancelled' }
try {
    $env:BAGISTO_ADMIN_EMAIL = $account.UserName
    $env:BAGISTO_ADMIN_PASSWORD = $account.GetNetworkCredential().Password
    npm --prefix packages/Webkul/Admin run test:e2e:headed -- auth.spec.ts --grep "should sign in with valid credentials and reach the dashboard"
} finally {
    Remove-Item Env:BAGISTO_ADMIN_EMAIL, Env:BAGISTO_ADMIN_PASSWORD -ErrorAction SilentlyContinue
    Remove-Variable account
}
```

To open the latest Admin report, run the command below. Command line runs have their own reports and do not appear in the dashboard history.

```powershell
npm --prefix packages/Webkul/Admin run test:e2e:report
```

### Where the code lives

**packages/Webkul/Admin/tests/e2e-pw** — Admin tests cover sign-in, roles, products and sales. The matching Shop folder includes search, cart and checkout. Installer tests need a separate blank store.

**tests/e2e-pw** — Shared settings, test data and reporting. Fixtures prepare the test. Page objects collect common actions such as signing in.

**tools/qa-studio/web** — The Vue dashboard sends your selected tests and options to the server.

**tools/qa-studio/server** — Node.js checks permissions and options. SQLite stores job history and activity.

**tools/qa-studio/worker** — The worker runs Playwright. The reporter sends events to the server, which streams updates to the dashboard.

To check the standalone framework without a store, stop the dashboard and run **npm test**, then **npm run test:dashboard**. The optional REST and GraphQL test needs a compatible extension and a private key. Some import tests also need access to test storage.

## Why is Start run disabled?

**Environment is grey** — Local pilot 8011 is already selected. Open Pilot 8011 to check its status.

**Viewer access** — Sign out and use the Operator or Maintainer code from the current terminal.

**Unavailable** — Start the approved pilot and use Check connectivity. The dashboard uses port 4178, the test store uses 8011 and its database uses 5433.

**No tests or too many tests** — Click Clear, select one case and click Review 1 selected. Wait for any request to finish. The maximum is 100 cases.

**Queue unavailable** — Open Execution history. If all four slots are full, wait for a job to finish.

**Store quarantined** — Check the interrupted run and follow the steps below.

**Browser missing or port busy** — Run npm run setup in the standalone repository if Chromium is missing. If port 4178 is busy, check for an existing dashboard before starting another one.

**Invalid access code** — Use the code from the current terminal. After repeated attempts, wait a minute and try again.

### Release a hold safely

1. Check the interrupted run ID and affected module. Make sure no worker is still changing the store.

2. Ask the host owner to check products, carts, orders, stock and customer changes. Restore the test store to a clean state using the approved backup or sample data.

3. Sign in as Maintainer. Open **Environments**, click **Check connectivity** and verify the correct store is reachable.

4. Only after these checks, click **Confirm inspected and reset** and accept the prompt. The button appears when a hold is active. Try one safe test first.

> This button releases the hold. It does not reset the database. If you are unsure, leave the hold in place.

### Shut down

Wait for jobs to finish. Sign out and press Ctrl+C in the dashboard terminal. If you started the private launcher yourself, run the following command in the same PowerShell window where you set $pilot. Leave shared database services running.

```powershell
pwsh -NoProfile -File $pilot stop
```

## Improve this guide

Check the current button names and permissions. Use simple instructions and screenshots from a disposable store. Remove personal details, access codes and credentials. Update the web, offline and PDF versions together. Test links and images before opening a pull request.

Guide structure inspired by the [Bagisto user guide](https://github.com/bagisto/user-guide).
