# Sift

A calm weekly email that answers one question: **do I need to act on my dependencies this week?**

For solo and indie developers on GitHub. Sift does not compete on detection. It gives a verdict: at most three items to fix, each with an exact command, a list of what is fine and why, and an explicit all-clear with proof of what was scanned.

**Status:** all five build steps work end to end on a dev deployment: the core, the paste box, Convex scans, email, and GitHub sign-in with the GitHub App. Email still uses Resend's test sender until a sending domain is set (see Open questions). Decisions are in [`docs/adr/`](docs/adr/). UI, UX and email design are in [`docs/ui.md`](docs/ui.md).

## How it works

1. The user signs in with GitHub through Clerk. Identity scopes only. We never request the OAuth `repo` scope.
2. The user installs the Sift GitHub App on the repos they choose. Permissions: **Contents read** and **Metadata read**. Nothing else.
3. A daily cron (05:30 UTC) reads the lockfiles whose blob SHA changed in each picked repo and parses them. A weekly cron matches the packages against OSV.dev, joins CISA KEV and EPSS, applies five rules, and sends one email.
4. A daily cron re-checks the stored package lists and sends an alert immediately for rules 1 and 2 only (malicious package, known exploited).

A paste box on the landing page parses a lockfile in the browser and shows a one-time verdict. No account. The lockfile never leaves the browser. The browser calls OSV.dev directly (OSV allows cross-origin calls, checked 2026-12-16). The browser also calls the FIRST EPSS API directly (it allows cross-origin calls). CISA KEV does not, so for KEV the browser calls a public Convex query (`kev.lookup`) with CVE IDs only. Package names never reach our server.

## Architecture

One Convex app serves everything. The browser and Convex run the same plain TypeScript core (`src/core/`), so the paste box, the `/app` page and the weekly email give the same verdict for the same lockfile.

```mermaid
flowchart LR
  subgraph Browser["Browser (React + Vite)"]
    Paste["/ paste box"]
    App["/app verdict"]
    Core1["src/core"]
  end
  subgraph Convex["Convex"]
    Q["queries and mutations<br/>app.home, kev.lookup, users"]
    A["actions<br/>github.connect, github.sync, scan"]
    Crons["crons"]
    DB[("tables<br/>users, installations, projects,<br/>packages, findings, kev, digests")]
    Core2["src/core"]
  end
  Clerk["Clerk<br/>GitHub sign-in"]
  GH["GitHub App API<br/>Contents read, Metadata read"]
  OSV["OSV.dev"]
  EPSS["FIRST EPSS"]
  KEV["CISA KEV"]
  Resend["Resend"]

  Paste --> Core1
  App --> Core1
  Core1 --> OSV
  Core1 --> EPSS
  Core1 -- "CVE IDs only" --> Q
  App -- "session token" --> Q
  Browser -- "sign in" --> Clerk
  Q --> DB
  A --> DB
  Crons --> A
  A --> Core2
  A --> GH
  Core2 --> OSV
  Core2 --> EPSS
  A --> KEV
  A --> Resend
  A -- "verified email,<br/>GitHub user token" --> Clerk
```

### The flows

1. **Paste box (`/`, no account).** The browser reads the lockfile, parses it, asks OSV.dev and EPSS directly, and asks Convex `kev.lookup` with CVE IDs only. It applies the five rules and shows the verdict. The lockfile and the package names never reach our server.
2. **Sign in.** "Sign in with GitHub" goes straight to GitHub through Clerk (identity scopes only). Clerk sends a session token that Convex accepts (`convex/auth.config.ts`). The action `users.store` creates the user row with the verified primary email from Clerk's Backend API.
3. **Connect (`/connect`).** The user installs the GitHub App on the repos they pick. GitHub returns to `/connect?installation_id=…`. The action `github.connect` checks with the user's own GitHub token (from Clerk) that the installation belongs to them, saves it, and schedules the first sync.
4. **Sync (daily, 05:30 UTC).** For each installation, Convex signs a short JWT with the App's private key (Web Crypto, ADR 0003), gets an installation token, lists the repos, and finds lockfiles in each repo tree. It reads a lockfile only when its blob SHA changed, parses it in memory, and stores only the package list and the blob SHA (ADR 0002). It removes projects whose lockfile is gone. A failed sync is recorded, so the next email says "no verdict" and never a wrong all-clear.
5. **Scans and email.** A daily scan (06:00 UTC) checks every stored package list and sends an immediate alert for new Act now items only (rules 1 and 2). The weekly scan (Monday 07:00 UTC) sends the digest: the verdict for all of the user's projects, or "No verdict this week" when OSV, KEV, EPSS or the GitHub sync failed. Every 6 hours a cron refreshes CISA KEV into the `kev` table.
6. **Home (`/app`).** The query `app.home` returns the user's stored package lists, and the browser checks them with the same core as the scan. It shows one verdict for all projects, the proof of what was scanned, and the "Email me when all is clear" switch.

### Code layout

```
src/core/        plain TypeScript, shared by the browser and Convex
  npm.ts, pnpm.ts, uv.ts, lockfile.ts    lockfile parsers and format detection
  graph.ts, purl.ts                      prod/dev scope and package URLs
  sources.ts                             OSV, EPSS and KEV clients (one retry on 5xx)
  findings.ts, rules.ts, commands.ts     alias merging, the five rules, fix commands
  check.ts, verdict.ts                   a whole check, and the verdict view of it
  email.ts, email-html.ts                headlines, email content, HTML and text
  github.ts                              App JWT, installation token, repo trees, project names
src/components/  React UI: paste box, verdict, top bar and account menu, /connect, /app
convex/          schema, crons, GitHub sync, scans, email sending, users, unsubscribe page
scripts/         pnpm check (live verdict for a lockfile), pnpm emails (email preview)
docs/            ui.md (UI, motion, email) and adr/ (decisions)
```

`src/core/` imports nothing from Convex or the DOM. That rule keeps one engine for every surface.

## Run it locally

Needs Node 22+ and pnpm.

```sh
pnpm install
pnpm test                 # offline tests: fixture lockfiles and recorded API responses
pnpm typecheck
pnpm check <lockfile>     # a live verdict for one lockfile (OSV.dev, CISA KEV, EPSS)
pnpm emails <lockfile>... # write the emails for these lockfiles to emails-preview/ (sends nothing)
```

To run the whole app:

1. `npx convex dev` creates a dev deployment and writes `VITE_CONVEX_URL` to `.env.local`. Keep it running.
2. Create a Clerk application with GitHub sign-in, activate its Convex integration, and put `VITE_CLERK_PUBLISHABLE_KEY` in `.env.local`.
3. Create a GitHub App with **Contents read** and **Metadata read** only, and its setup URL set to `<your origin>/connect`. Put its slug in `VITE_GITHUB_APP_SLUG`.
4. Set the Convex environment variables in the table below.
5. `pnpm dev` and open http://localhost:5173.

The paste box works with step 1 only.

## Deploy

The frontend is a static Vite build on Vercel; the backend is a Convex production deployment. `vercel.json` sets the build command (`npx convex deploy --cmd 'pnpm run build'`), which deploys the Convex functions and builds the frontend against the production deployment, and it sends every path to `index.html` so `/app`, `/connect` and `/sso-callback` load directly.

1. In the Convex dashboard, create the production deployment and a production deploy key with the `deployment:deploy` permission.
2. Set the production environment with `npx convex env set --prod NAME value`: every variable in the table below. The first four are required by `convex/convex.config.ts`, so a deploy fails without them.
3. Import the repo in Vercel and set `CONVEX_DEPLOY_KEY` (Production only), `VITE_CLERK_PUBLISHABLE_KEY` and `VITE_GITHUB_APP_SLUG`. Deploy.
4. Set `APP_URL` to the site's address, and the GitHub App's setup URL to `<address>/connect`.

Clerk production instances need a custom domain; on a `*.vercel.app` address, use a Clerk development instance until you have one.

## Supported lockfiles (v1)

| Ecosystem | File | Versions | Scope source |
|---|---|---|---|
| npm | `package-lock.json` | lockfileVersion 2 and 3 | `dev: true` flag per package |
| pnpm | `pnpm-lock.yaml` | lockfile v6 and v9 (pnpm 8 and later; pnpm 11+ files with two YAML documents too) | v6: `dev` flag. v9: walk the graph from each importer's `dependencies` |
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

- **The subject line gives the verdict:** "Sift: " + the headline from the templates in `docs/ui.md`, for example "Sift: 1 thing to fix in api-server. 11 projects are fine." or "Sift: All 12 projects are fine this week."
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
- **No verdict without current data.** If the data is stale or OSV cannot be reached, the weekly email says so ("Sift: No verdict this week") and never sends an all-clear.
- Use the words "probably fine", never "safe".

## Privacy and trust

- We fetch only lockfile paths. We store only package lists (purl, scope, direct, and the names of the packages that bring each one in) and blob SHAs. **We never store a lockfile or any other file.**
- We never request write permissions. We open no PRs.
- GitHub cannot limit Contents read to some files. We say this plainly on the install page and in the email footer.

## Stack and layout

One Convex app: pnpm, React 19, Vite, Tailwind 4, Base UI, Convex, Clerk, and the Convex Resend component. The GitHub App JWT is signed with Web Crypto, with no GitHub SDK. Tests use Vitest and `convex-test`.

See Architecture for the code layout.

### Deployment environment

Set with `npx convex env set NAME value`.

| Name | Use |
|---|---|
| `RESEND_API_KEY` | Resend API key |
| `APP_URL` | The web app's origin, for links in email (`http://localhost:5173` on dev) |
| `EMAIL_FROM` | Sender, for example `Sift <digest@mail.example.com>`. Default: Resend's test sender |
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
| `installations` | userId, GitHub installationId, syncedAt, syncFailedAt |
| `projects` | installationId, repo, lockfile path, ecosystem, blob SHA, status (`ok` / `not_scanned` + reason), lastScannedAt |
| `packages` | projectId, purl, name, version, scope, direct, parents (name, and the npm range when the lockfile records it) |
| `vulns` | Not built yet: the OSV record cache (Scaling, lever 3). Scans fetch records live until volume needs it |
| `findings` | projectId, purl, name, version, osvId, rule, bucket, reason, firstSeen, resolvedAt |
| `kev` | cveId |
| `feeds` | the KEV catalog's release and when we last refreshed it |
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
2. **The Resend sending domain.** Use a subdomain such as `mail.<domain>`. Until it is set, email uses Resend's test sender.

## License

[MIT](LICENSE).
