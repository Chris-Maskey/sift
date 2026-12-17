# Quiet Deps

A calm weekly email that answers one question: **do I need to act on my dependencies this week?**

For solo and indie developers on GitHub. Quiet Deps does not compete on detection. It gives a verdict: at most three items to fix, each with an exact command, a list of what is fine and why, and an explicit all-clear with proof of what was scanned.

Status: steps 1 to 4 built and tested (core, paste box, Convex scans, email). Email still uses Resend test mode until the sending domain is set (Open questions). Run `pnpm test`, `pnpm typecheck`, or `pnpm check <lockfile>` for a live verdict. Research lives in `reports/` and `research_notes/`, which are kept local and not in git. Decisions: [`docs/adr/`](docs/adr/). UI, UX and email design: [`docs/ui.md`](docs/ui.md). Where this README and the report differ, this README is correct.

## How it works

1. The user signs in with GitHub through Clerk. Identity scopes only. We never request the OAuth `repo` scope.
2. The user installs the Quiet Deps GitHub App on the repos they choose. Permissions: **Contents read** and **Metadata read**. Nothing else.
3. A daily cron (05:30 UTC) reads the lockfiles whose blob SHA changed in each picked repo and parses them. A weekly cron matches the packages against OSV.dev, joins CISA KEV and EPSS, applies five rules, and sends one email.
4. A daily cron re-checks the stored package lists and sends an alert immediately for rules 1 and 2 only (malicious package, known exploited).

A paste box on the landing page parses a lockfile in the browser and shows a one-time verdict. No account. The lockfile never leaves the browser. The browser calls OSV.dev directly (OSV allows cross-origin calls, checked 2026-12-16). The browser also calls the FIRST EPSS API directly (it allows cross-origin calls). CISA KEV does not, so for KEV the browser calls a public Convex query (`kev.lookup`) with CVE IDs only. Package names never reach our server.

## Supported lockfiles (v1)

| Ecosystem | File | Versions | Scope source |
|---|---|---|---|
| npm | `package-lock.json` | lockfileVersion 2 and 3 | `dev: true` flag per package |
| pnpm | `pnpm-lock.yaml` | lockfile v6 and v9 | v6: `dev` flag. v9: walk the graph from each importer's `dependencies` |
| uv | `uv.lock` | current format | Walk the graph from the root package's non-dev dependencies |

- **Scope rule:** a package is `prod` if any path from a prod root reaches it. Otherwise it is `dev`. Optional dependencies count as `prod`.
- **Not supported:** npm lockfileVersion 1, yarn, poetry, and all other ecosystems. A project with one of these shows as "not scanned" in the proof footer, with the reason.
- **Monorepos:** each lockfile path is one project.

## Verdict rules

The rules run in order. The first match wins.

| # | Condition | Bucket | Reason in email |
|---|---|---|---|
| 1 | OSV ID starts with `MAL-`, any scope | **Act now** (sent at once) | "Malicious package. Remove it." |
| 2 | A CVE alias is in CISA KEV, prod scope | **Act now** (sent at once) | "Known exploited (CISA KEV)." |
| 3 | Dev scope | Fine | "Dev-only. Not shipped." |
| 4 | Prod, fix available, and (EPSS ≥ `EPSS_THRESHOLD` or no EPSS score and severity critical) | **Fix this week** | "EPSS 23%: fix with `<command>`" |
| 5 | Everything else | Fine, or **Watching** if no fix exists or there is no EPSS score and no severity label | "Low exploit likelihood (EPSS 0.4%)" / "No fix yet, watching" / "Not scored yet, watching" |

- `EPSS_THRESHOLD = 0.10`. One named constant. Tune it with real data.
- **Severity** comes from the GHSA `database_specific.severity` label on any record in the alias group. We do not calculate CVSS scores. A prod finding with no EPSS score and no label goes to Watching, never to Fine.
- Every scan logs how many findings each rule matched.
- Malware ignores scope. "Dev-only" never makes malware fine.
- No LLM decides or writes a verdict.

## Data sources

| Source | Use | Refresh |
|---|---|---|
| OSV.dev API | The only vulnerability source. `POST /v1/querybatch` with purls, then `GET /v1/vulns/{id}` | Records cached by `modified` |
| CISA KEV JSON | Known-exploited CVEs, joined on OSV `aliases` | Every 6 hours, into the `kev` table |
| FIRST EPSS API | Exploit likelihood, only for CVEs that users have | Fetched at each scan |

- OSV compares versions, so we do not write version-range logic.
- We use `semver` (npm, pnpm) and `@renovatebot/pep440` (uv) only to pick the smallest fixed version above the current one.
- The OSV ID is the canonical key. Merge duplicates on `aliases` with union-find. Never merge on `related`.
- Drop `withdrawn` records on every refresh and say so in the email.
- Parsers for OSV, KEV and EPSS must accept unknown fields.
- **No verdict without current data.** If the KEV or EPSS data is older than 72 hours, or OSV cannot be reached, give no verdict. Say what failed (see `docs/ui.md`, States). A wrong "all fine" is the worst failure.
- Not used: NVD, deps.dev.

## Scaling

The load is network-bound, not CPU-bound. Even 100,000 users with 10 repos each is about 2 lockfiles per second. The design uses these levers:

1. Skip any lockfile whose git blob SHA has not changed since the last scan.
2. Collect the unique purls across all users in a cycle and query OSV once per purl.
3. Cache OSV records and refresh one only when its `modified` time changes.
4. Query EPSS only for CVEs that appear in findings.

If OSV API volume becomes a problem, mirror OSV locally. That moves version comparison to our side, and that is the point to add a Go service (see ADR 0001).

## The email

Sent through the [Convex Resend component](https://www.convex.dev/components/resend). Layout, colors, headlines and the alert email: [`docs/ui.md`](docs/ui.md#email).

- **The subject line gives the verdict:** "Quiet Deps: " + the headline from the templates in `docs/ui.md`, for example "Quiet Deps: 1 thing to fix in api-server. 11 projects are fine." or "Quiet Deps: All 12 projects are fine this week."
- **Needs action:** at most 3 cards, plus every Act now item (never hidden). Each shows the package, the current and fixed versions, the project, the reason, and the exact command.
- **Fix commands:**

  | Ecosystem | Direct dependency | Indirect dependency | If that is not enough |
  |---|---|---|---|
  | npm | `npm install foo@x` | `npm update foo` when x fits every parent's range, else an `"overrides"` snippet for `package.json` | — |
  | pnpm | `pnpm add foo@x` | `pnpm update foo` | `"pnpm": { "overrides": … }` in `package.json` |
  | uv | `uv add 'foo>=x'` | `uv lock --upgrade-package 'foo>=x'` | `override-dependencies` in `[tool.uv]` |

  Only `package-lock.json` records parent ranges, so only npm can choose between update and override. pnpm and uv show the fallback with the command. Checked against npm 11, pnpm 10 and uv 0.11 on 2026-12-16: `npm update foo` and `pnpm update foo` move indirect copies, pnpm 10 honors `pnpm.overrides` in `package.json`, and `uv lock --upgrade-package 'foo>=x'` fails with a clear message when a parent excludes x. Malicious packages get a remove command (`npm uninstall`, `pnpm remove`, `uv remove`), or the name of the parent that brings them in.
- **Fine, and why:** grouped by reason.
- **Changed since last week:** resolved and withdrawn items.
- **Proof footer:** the projects scanned, the lockfile SHAs, the OSV snapshot time, any projects not scanned and why, the data we read and store, and CC-BY credits (GHSA, PyPA).
- **The all-clear is on by default.** The setting "Email me when all is clear" can be turned off; the user then gets email only when action is needed.
- **No verdict without current data.** If the data is stale or OSV cannot be reached, the weekly email says so ("Quiet Deps: No verdict this week") and never sends an all-clear.
- Use the words "probably fine", never "safe".

## Privacy and trust

- We fetch only lockfile paths. We store only package lists (purl, scope, direct, and the names of the packages that bring each one in) and blob SHAs. **We never store a lockfile or any other file.**
- We never request write permissions. We open no PRs.
- GitHub cannot limit Contents read to some files. We say this plainly on the install page and in the email footer.

## Stack and layout

One Convex app: pnpm, React, Vite, Tailwind, Convex, Clerk, the Convex Resend component, and `@octokit/auth-app`. Tests use Vitest.

```
convex/      schema, crons, actions, email
src/core/    lockfile parsers, OSV/KEV/EPSS clients, rules, email content
src/         React app: landing (paste box), /connect, /app (see docs/ui.md)
```

`src/core/` is plain TypeScript. It imports nothing from Convex or the DOM, so the browser and Convex run the same code.

### Deployment environment

Set with `npx convex env set NAME value`.

| Name | Use |
|---|---|
| `RESEND_API_KEY` | Resend API key |
| `APP_URL` | The web app's origin, for links in email (`http://localhost:5173` on dev) |
| `EMAIL_FROM` | Sender, for example `Quiet Deps <digest@mail.example.com>`. Default: Resend's test sender |
| `RESEND_TEST_MODE` | `false` to send to real addresses. Default: test mode, which delivers only to Resend's test addresses |
| `CLERK_JWT_ISSUER_DOMAIN` | Clerk's Frontend API URL. Convex accepts its session tokens (`convex/auth.config.ts`) |
| `CLERK_SECRET_KEY` | Clerk Backend API: the user's verified email, and their GitHub token for the installation ownership check |
| `GITHUB_APP_ID` | The GitHub App's ID, the issuer of its JWT |
| `GITHUB_APP_PRIVATE_KEY` | The App's private key, as GitHub gives it (PKCS#1 PEM). Set it with `-- "$(cat key.pem)"` |

The frontend reads `VITE_CONVEX_URL`, `VITE_CLERK_PUBLISHABLE_KEY` and `VITE_GITHUB_APP_SLUG` from `.env.local`.

### Tables

| Table | Fields |
|---|---|
| `users` | Clerk user ID, email, `allClearEmails` (default true), unsubscribe token, `unsubscribedAt` |
| `installations` | userId, GitHub installationId |
| `projects` | installationId, repo, lockfile path, ecosystem, blob SHA, status (`ok` / `not_scanned` + reason), lastScannedAt |
| `packages` | projectId, purl, name, version, scope, direct, parents (name, and the npm range when the lockfile records it) |
| `vulns` | Not built yet: the OSV record cache (Scaling, lever 3). Scans fetch records live until volume needs it |
| `findings` | projectId, purl, name, version, osvId, rule, bucket, reason, firstSeen, resolvedAt |
| `kev` | cveId, dateAdded |
| `epss` | Not built yet: scans fetch EPSS live, which is always current. Add the daily copy when volume needs it |
| `digests` | userId, createdAt, verdict (counts per rule) or no verdict (the failed source), Resend email ID |

## Checks

- Fixture lockfiles for each supported format and version, with known vulnerable packages.
- Recorded OSV, KEV and EPSS responses, so tests run offline and give the same result each time.
- A table test that covers each of the five rules and their order.

## Build order

Each layer works end to end before the next starts.

1. **Core:** npm, pnpm and uv parsers, the OSV client, KEV and EPSS joins, the five rules, and tests.
2. **Paste box:** the landing page runs the core in the browser.
3. **Convex:** schema, the KEV refresh, and weekly and daily scan crons over stored projects.
4. **Email:** the digest and the immediate alerts through the Resend component.
5. **GitHub App and Clerk:** sign-in, install, and lockfile fetch.

## Not in v1

| Skipped | Revisit when |
|---|---|
| Fix PRs, write permissions | Users ask to have the fix applied for them |
| Reachability | Go users arrive; add govulncheck through a Go CLI |
| Webhooks | Users want updates in the middle of the week |
| GitLab, Bitbucket | Users outside GitHub ask for the digest |
| CycloneDX upload | Users ask for a lockfile format we do not support |
| SBOM/VEX output, SSVC, CSAF | Enterprise or EU CRA customers ask |
| Slack, dashboards, teams, billing | Paying users ask |
| yarn, poetry, Maven, Go, Rust, containers | There is demand; add through an OSV-SCALIBR CLI |

## Open questions

1. **The EPSS API terms of use** are not confirmed. Check before launch. If the API terms are a problem, use FIRST's daily CSV of all scores instead.
2. **The Resend sending domain.** Use a subdomain such as `mail.<domain>`. Until step 4, use Resend's test sender.
