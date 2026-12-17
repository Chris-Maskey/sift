# Sift eval criteria

Pass/fail criteria for the whole app. Each one comes from `README.md`, `docs/ui.md` or an ADR. Use them to judge a release, a deploy, or a change.

**Priority.** **P0**: a fail blocks release. It gives a wrong verdict, a wrong all-clear, leaks data, or breaks a core flow. **P1**: a fail must be fixed before users see it. **P2**: polish.

**How to check.**

- **Test `file`**: an offline test checks it now (`pnpm test`).
- **Live**: run it against the real APIs or a deployment (`pnpm check`, `pnpm emails`, the Convex dashboard).
- **Manual**: in a browser, on the deployed site.
- **Gap**: nothing checks it yet.

A release passes when every P0 passes, and every P0 marked Gap has been checked once by hand.

## 1. Verdict rules

| ID | Criterion | P | Check |
|---|---|---|---|
| V1 | The five rules run in order, and the first match wins. | P0 | Test `rules.test.ts` |
| V2 | An OSV ID that starts with `MAL-` is Act now in any scope, dev included. | P0 | Test `rules.test.ts`, `findings.test.ts` |
| V3 | A prod finding with a CVE alias in CISA KEV is Act now. A dev finding with the same CVE is Fine. | P0 | Test `rules.test.ts` |
| V4 | A prod finding with a fix and EPSS ≥ `EPSS_THRESHOLD` (0.10) is Fix this week. EPSS just below it is Fine, even with a critical label. | P0 | Test `rules.test.ts` |
| V5 | A prod finding with a fix, no EPSS score and a GHSA severity of critical is Fix this week. | P0 | Test `rules.test.ts` |
| V6 | A prod finding with no EPSS score and no severity label is Watching, never Fine. | P0 | Test `rules.test.ts` |
| V7 | A prod finding with no fix is Watching ("No fix yet"). | P0 | Test `rules.test.ts` |
| V8 | `EPSS_THRESHOLD` is one named constant, and every use reads it, the "10%" copy included. | P1 | Gap (grep for literal `0.1`/`10%`) |
| V9 | Records are merged on `aliases` with union-find, transitive aliases included, and never on `related`. The OSV ID is the key. | P0 | Test `findings.test.ts` |
| V10 | Withdrawn records are dropped, and the email says so in "Changed since last week". | P1 | Test `findings.test.ts` (drop), Gap (email row) |
| V11 | A merged finding takes the highest EPSS in its group and prefers the GHSA ID. | P1 | Test `findings.test.ts` |
| V12 | No LLM is called anywhere in the verdict path. | P0 | Gap (grep dependencies and `src/core/` for model SDKs) |
| V13 | The paste box, `/app` and the weekly email give the same verdict for the same lockfile and the same data. | P0 | Gap (one test that runs one fixture through all three) |
| V14 | Each scan logs the count of findings per rule. | P2 | Live (Convex logs) |

## 2. No wrong calm

| ID | Criterion | P | Check |
|---|---|---|---|
| N1 | If OSV cannot be reached, there is no verdict. The check throws and nothing says "fine". | P0 | Test `check.test.ts` |
| N2 | If the KEV data is older than 72 hours, the weekly email is "Sift: No verdict this week." and the daily run retries. | P0 | Test `scan.test.ts` |
| N3 | If the EPSS data is older than 72 hours or cannot be fetched, there is no verdict. | P0 | Gap |
| N4 | After a failed GitHub sync, the weekly email gives no verdict and never uses last week's package list. | P0 | Test `scan.test.ts` |
| N5 | A daily alert run with data unavailable sends nothing. | P0 | Gap |
| N6 | The no-verdict email names what failed, gives the date of the last full verdict, and never reads as an all-clear. | P0 | Test `email.test.ts` |
| N7 | On Home with OSV unreachable, there is no verdict. The last full verdict is shown muted under "Last full verdict: <date>". | P0 | Manual (block `api.osv.dev` in DevTools) |
| N8 | "All N projects are fine" shows only when every project was scanned. Otherwise "N of M … 1 project not scanned." | P0 | Test `email.test.ts` (`projectsHeadline`) |
| N9 | A project that changes to not scanned always triggers an email, even with all-clear emails off. | P1 | Gap |
| N10 | The OSV, KEV and EPSS clients retry once on a 5xx and accept unknown fields. | P1 | Gap (only the GitHub client's retry is tested) |

## 3. Lockfile parsing

| ID | Criterion | P | Check |
|---|---|---|---|
| L1 | npm lockfileVersion 2 and 3, pnpm v6, v9 and pnpm 11+ (two YAML documents) and `uv.lock` parse to the right package list. | P0 | Test `lockfile.test.ts` (fixtures from the real tools) |
| L2 | Scope: a package is prod if any path from a prod root reaches it. Optional deps count as prod. | P0 | Test `lockfile.test.ts` |
| L3 | uv: project deps are prod, dependency groups are dev. | P0 | Test `lockfile.test.ts` |
| L4 | npm keeps parent ranges only for the copy that a parent resolves to. | P1 | Test `lockfile.test.ts` |
| L5 | Purls are correct, and PyPI names are normalized. | P0 | Test `lockfile.test.ts`, `findings.test.ts` |
| L6 | `yarn.lock` and `poetry.lock` give "… isn't supported yet." npm v1 gives the upgrade message. Other text gives "doesn't look like …". No network call is made. | P1 | Test `check.test.ts` (no network), Manual (copy) |
| L7 | Each lockfile path in a monorepo is one project. | P1 | Test `github.test.ts` |

## 4. Fix commands

| ID | Criterion | P | Check |
|---|---|---|---|
| C1 | The fix is the smallest fixed version above the current one (semver, PEP 440). | P0 | Test `findings.test.ts` |
| C2 | Direct deps get `npm install foo@x` / `pnpm add foo@x` / `uv add 'foo>=x'`. | P0 | Test `findings.test.ts` |
| C3 | npm indirect: `npm update foo` when x fits every parent's range, else an `"overrides"` snippet. | P0 | Test `findings.test.ts` |
| C4 | pnpm and uv indirect show the update command and the override fallback. | P1 | Test `findings.test.ts` |
| C5 | Malware gets a remove command (direct) or names the parent (indirect), even when other findings have fixes. | P0 | Test `findings.test.ts`, `verdict.test.ts` |
| C6 | Fine and Watching findings have no command. | P1 | Test `findings.test.ts` |
| C7 | The commands work when run on a real project. | P1 | Live (run one per ecosystem on a fixture copy) |

## 5. Paste box (`/`)

| ID | Criterion | P | Check |
|---|---|---|---|
| P1 | The lockfile and the package names never leave the browser. Only OSV.dev and EPSS get purls/CVEs, and Convex gets only CVE IDs (`kev.lookup`). | P0 | Manual (DevTools Network on a paste) |
| P2 | `kev.lookup` accepts only CVE IDs and returns only KEV membership. | P0 | Gap (read the validator, add a test) |
| P3 | Paste, file pick and drag-and-drop all work. A large file is never rendered in the textarea. The summary row shows the name, size and package count. | P1 | Manual |
| P4 | Files over 20 MB show "This file is too large to check in the browser." | P1 | Manual |
| P5 | The loader shows only after 150 ms and then stays at least 400 ms. | P2 | Manual |
| P6 | "Clear" removes the verdict at once and moves focus to the textarea. | P2 | Manual |
| P7 | With OSV blocked, the paste shows "We couldn't reach OSV.dev. Nothing was checked. Try again." | P0 | Manual |
| P8 | A real vulnerable lockfile gives the expected verdict on the live site. | P0 | Live (`pnpm check` on a fixture, compare with a paste of the same file) |

## 6. Sign-in and routes

| ID | Criterion | P | Check |
|---|---|---|---|
| R1 | "Sign in with GitHub" goes straight to GitHub with identity scopes only, never `repo`. | P0 | Manual (read the scopes on the GitHub consent screen) |
| R2 | `users.store` creates one row with the verified primary email, keeps the unsubscribe token, and follows email changes. | P0 | Test `users.test.ts` |
| R3 | A caller with no session, or a Clerk user with no verified email, is refused. | P0 | Test `users.test.ts` |
| R4 | Each route guard in `docs/ui.md` works: signed out on `/app` or `/connect` goes to `/`; signed in on `/` goes to `/app`; no installation goes to `/connect`; and so on. | P1 | Gap (Manual for now) |
| R5 | A cancelled sign-in lands on `/?sign_in=failed` with "Sign-in didn't finish. Try again." | P1 | Manual |
| R6 | `/app`, `/connect` and `/sso-callback` load on a direct visit and a refresh. | P0 | Live (curl 200), Manual |
| R7 | The account menu shows the name, the email (cut off with "…"), "Manage repos on GitHub" and "Sign out". | P2 | Manual |

## 7. GitHub connect and sync

| ID | Criterion | P | Check |
|---|---|---|---|
| G1 | The GitHub App asks for Contents read and Metadata read only. | P0 | Manual (App settings page) |
| G2 | `github.connect` refuses an installation that GitHub does not list for this user, and `/connect` shows "This installation belongs to another GitHub account." | P0 | Test `github.test.ts` (convex), Manual (copy) |
| G3 | `setup_action=request` shows the "Waiting for an owner …" message. `setup_action=update` rescans and goes to `/app`. | P1 | Gap |
| G4 | The App JWT is RS256, signed with Web Crypto from a PKCS#1 or PKCS#8 key. | P0 | Test `src/core/github.test.ts` (PKCS#1), Gap (PKCS#8) |
| G5 | Sync reads a lockfile only when its blob SHA changed, and removes projects whose lockfile is gone. | P0 | Test `github.test.ts`, `scan.test.ts` |
| G6 | An empty repo (409) has no lockfiles and is not an error. | P1 | Test `src/core/github.test.ts` |
| G7 | A failed sync is recorded and cleared on the next good sync. | P0 | Test `github.test.ts` (convex) |
| G8 | An installation uninstalled on GitHub is removed. | P1 | Test `github.test.ts` (convex) |
| G9 | The first scan after install finishes, and `/connect` replaces itself with `/app`. | P0 | Manual (on prod, after the App's setup URL points at prod) |

## 8. Data storage and privacy

| ID | Criterion | P | Check |
|---|---|---|---|
| D1 | No table holds lockfile contents or any repo file. Only purl, scope, direct, parents and the blob SHA (ADR 0002). | P0 | Test `scan.test.ts`, Live (read `packages` in the dashboard) |
| D2 | No code path asks for GitHub write permissions or the OAuth `repo` scope. | P0 | Gap (grep), Manual (R1, G1) |
| D3 | Every public Convex function checks the caller. `app.home` returns only the caller's own data, `setAllClearEmails` changes only the caller's row, and `github.connect` checks ownership. | P0 | Gap (run the `convex-authz` audit) |
| D4 | No secret reaches the frontend bundle. Only the `VITE_*` values are public. | P0 | Live (grep `dist/` for `sk_`, `BEGIN RSA`, `re_`) |
| D5 | `src/core/` imports nothing from `convex/`, Convex packages or the DOM. | P1 | Gap (grep, or a lint rule) |

## 9. Scans and crons

| ID | Criterion | P | Check |
|---|---|---|---|
| S1 | The crons run on schedule: KEV every 6 h, sync daily at 05:30 UTC, the daily scan at 06:00, the weekly scan on Monday at 07:00. | P0 | Live (Convex dashboard, Schedules and logs) |
| S2 | The weekly scan writes findings and one digest per user, and emails the verdict. | P0 | Test `scan.test.ts` |
| S3 | The daily scan alerts only on new Act now items, and alerts once per item. | P0 | Test `scan.test.ts`, `email.test.ts` |
| S4 | Findings that disappear are resolved and listed in "Changed since last week". | P1 | Test `scan.test.ts` (resolve), Gap (email row) |
| S5 | The weekly job retries daily until it succeeds after a no-verdict week. | P0 | Test `scan.test.ts` |
| S6 | The KEV refresh fills the `kev` table, and `feeds` records the release and the refresh time. | P0 | Live (dashboard, after the first run) |

## 10. Email

| ID | Criterion | P | Check |
|---|---|---|---|
| E1 | The subject is "Sift: " + the headline from the templates in `src/core/`. | P0 | Test `email.test.ts` |
| E2 | Every Act now item is a full card. Fix this week items fill the cards to 3. The rest are counted with a link to `/app`. | P0 | Test `email.test.ts` |
| E3 | Fine groups show at most 10 rows, highest EPSS first, then "And N more packages in Sift". | P1 | Test `email.test.ts` |
| E4 | All-clear email goes out only when the user wants it. Act now, Fix this week, No verdict and coverage changes always go out. | P0 | Test `scan.test.ts` (all-clear), Gap (coverage change) |
| E5 | Every email has a plain-text part with the exact command and the unsubscribe link. | P1 | Test `email.test.ts` |
| E6 | HTML escapes advisory text, puts the status word first, and uses only the hex colors in `docs/ui.md`. | P0 | Test `email.test.ts` |
| E7 | `List-Unsubscribe` and `List-Unsubscribe-Post` headers are sent. A GET to `/unsubscribe` only asks, and a POST stops all email. | P0 | Test `scan.test.ts` |
| E8 | A bad unsubscribe token gives 404 and changes nothing. | P1 | Test `scan.test.ts` |
| E9 | The email renders correctly in Gmail, Apple Mail and Outlook, in light mode, at 560 px. | P1 | Live (`pnpm emails`, then send to test inboxes) |
| E10 | The words "safe" and "urgent" and the "!" character never appear in any email or UI copy. | P1 | Gap (grep test over templates) |
| E11 | The proof footer lists the projects, SHAs, the OSV snapshot time, projects not scanned and why, the data we read and store, and the CC-BY credits. | P1 | Test `email.test.ts` (partial), Manual |
| E12 | Real email delivery works: a sending domain is set and `RESEND_TEST_MODE=false`. | P0 at launch | Live (open question 2 in the README) |

## 11. UI, accessibility and motion

| ID | Criterion | P | Check |
|---|---|---|---|
| U1 | Every screen opens with the verdict headline. Its first sentence is at headline size and the rest muted under it. | P1 | Test `verdict.test.ts` (split), Manual |
| U2 | Status is never color alone: an icon, a word and a color in the app, a word and a color in email. | P0 | Manual |
| U3 | Text contrast is ≥ 4.5:1 and control borders ≥ 3:1, in light and dark. | P1 | Manual (axe or Lighthouse) |
| U4 | Every control works from the keyboard and has a visible focus ring. Hit targets are ≥ 36 px. | P1 | Manual |
| U5 | One persistent `aria-live="polite"` region gets the headline after a paste or scan, and gets errors. The loader has `role="status"`. | P1 | Manual (screen reader) |
| U6 | Only the animations in the Motion table exist. With `prefers-reduced-motion`, transforms are 0 ms and the loader is static. | P2 | Manual |
| U7 | Copy fails safely: "Couldn't copy. Select the text." A failed email-setting save reverts the Switch and shows "Couldn't save. Try again." | P2 | Manual |
| U8 | The layout holds at 360 px wide and in dark mode. | P2 | Manual |
| U9 | No libraries are used outside the Libraries table in `docs/ui.md`. | P2 | Gap (compare `package.json` with the table) |

## 12. Deploy and operations

| ID | Criterion | P | Check |
|---|---|---|---|
| O1 | A push to `main` deploys the Convex functions and the frontend together, and the build fails if a required Convex env var is missing. | P0 | Live (Vercel build log) |
| O2 | `pnpm test` and `pnpm typecheck` pass, and tests make no network calls. | P0 | Test (run with the network off) |
| O3 | Prod `APP_URL` and the GitHub App setup URL point at the deployed address. | P0 | Live, Manual |
| O4 | Production errors are visible within a day (Convex logs, Vercel runtime errors). | P1 | Live |
| O5 | The EPSS API terms are confirmed before launch. | P0 at launch | Gap (open question 1 in the README) |
