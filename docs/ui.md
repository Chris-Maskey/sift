# Quiet Deps UI and UX

The product is a verdict. The UI has one job: make the verdict easy to read, and prove it. Everything else stays out of the way.

Sources: Emil Kowalski's design-engineering and animation rules (the `emil-design-eng`, `animate` and `pick-ui-library` skills), and the reference sites listed under [Libraries](#libraries).

## Principles

1. **Calm.** No alarms, no red badges with counts, no exclamation marks. Red appears only for "Act now", and that is rare.
2. **The verdict comes first.** Every screen and every email opens with one sentence: what to do this week, or that there is nothing to do.
3. **Show the proof.** Every verdict shows what was scanned, when, and against which data. The proof is visible text, never hidden in a tooltip.
4. **Never a wrong calm.** If the data behind a verdict is missing, show no verdict. A wrong "all fine" is the worst failure this product can have.
5. **Status is never color alone.** In the app, each status has an icon, a word, and a color. In email, a word and a color.
6. **Motion confirms, never decorates.** Data does not move. Things the user sees often animate fast or not at all.
7. **Premium through restraint.** Good type, generous space, hairline borders, one accent color, and exact details. No gradients, glass, glow or illustration.

## Routes

The app has three screens and one callback route. There is no dashboard, no project list and no charts.

**Top bar**, on every screen: the "Quiet Deps" wordmark on the left. On the right, signed out: a small secondary "Sign in with GitHub" button. Signed in: the GitHub avatar and `@login`, which open the account menu: the name, "Digest goes to <email>", "Manage repos on GitHub" (the App's `/apps/<slug>/installations/new` page) and "Sign out". The primary "Sign in with GitHub" button at the end of the landing page shows only when signed out.

| Route | Screen | Content |
|---|---|---|
| `/` | Landing | The headline, a sample verdict subject line, the paste box, three "how it works" steps, the privacy statement, and "Sign in with GitHub". After a paste, the `Verdict` appears here in place |
| `/sso-callback` | — | Clerk's OAuth callback (`HandleSSOCallback`). Both sign-in buttons start GitHub sign-in directly (Clerk `signIn.sso`, strategy `oauth_github`), so there is no second sign-in screen. If Clerk Protect challenges a new account, Clerk shows its bot check here, then sign-in finishes |
| `/connect` | Connect | One step: install the GitHub App (copy below). The App's Setup URL is `/connect`, so GitHub returns here with `installation_id` and `setup_action`. Convex checks that the installation belongs to the signed-in user (GitHub `GET /user/installations` with the user's GitHub token from Clerk), stores it, and starts the first scan. The page then shows the first scan in progress |
| `/app` | Home | The `Verdict` for all projects and the `Switch` "Email me when all is clear". The browser checks the stored package lists with the same core as the email (OSV.dev and EPSS direct, KEV through Convex), so Home and the email say the same thing. "Manage repos on GitHub" and "Sign out" are in the top bar's account menu |

**The email setting.** On by default. Off means no email for "All clear" or "Only Watching". These are always sent: Act now, Fix this week, No verdict, and any week in which a project changed to not scanned. A change in coverage is never silent.

**Route guards.**

| Case | Result |
|---|---|
| Signed out, on `/app` or `/connect` | Go to `/` |
| Signed in, on `/` | Go to `/app` |
| Signed in, no installation, on `/app` | Go to `/connect` |
| Signed in, installation exists, on `/connect` with no `installation_id` | Go to `/app` |
| First scan ends on `/connect` | Go to `/app` (replace history). The verdict plays its entrance once |
| `setup_action=update` (repos changed on GitHub) | Store the change, rescan, go to `/app` |
| Install ownership check fails | `/connect` shows "This installation belongs to another GitHub account." and the install button |
| `setup_action=request` (an org owner must approve) | `/connect` shows "Waiting for an owner of the organization to approve the install. We'll email you when it's done." |
| Sign-in cancelled or failed at `/sso-callback` | Go to `/?sign_in=failed` with "Sign-in didn't finish. Try again." under the sign-in button |

**One `Verdict` component** renders the paste result and the Home verdict. The email uses the same content model from `src/core/`, so the app and the email always say the same thing.

### Connect copy

> **Install the Quiet Deps GitHub App**
> Contents: read. Metadata: read. Nothing else.
> GitHub can't limit read access to some files, so the app could read any file in the repos you pick. We fetch only lockfiles, and we never store them. We store only package names and versions.
> [Install on GitHub]

### Landing copy

> **Do I need to fix anything this week?**
> Quiet Deps checks your lockfiles every week and sends one calm email: what to fix, with the exact command, and why the rest is probably fine.
>
> *(sample subject line, in mono)* Quiet Deps: 1 thing to fix in api-server. 11 projects are fine.
>
> *(paste box)* Paste a package-lock.json, pnpm-lock.yaml or uv.lock. It stays in your browser.
>
> **How it works**
> 1. Sign in with GitHub and pick your repos.
> 2. Every week we read only your lockfiles and check them against OSV.dev, CISA KEV and EPSS.
> 3. You get one email. Most weeks it says you're fine, and shows why.
>
> **What we read and keep.** Read access to the repos you pick, and we fetch only lockfiles. We store package names and versions, never your files. We never ask for write access.
>
> [Sign in with GitHub]

### Verdict layout (top to bottom)

1. **Headline.** From the templates below. Large and calm. No icon competes with it. The page shows the first sentence at headline size and any later sentences under it at lead size, muted ("Act now: 3 issues in 3 projects." over "4 more things to fix."). The email subject keeps the whole template.
2. **Needs action:** Act now items first, then Fix this week items by EPSS, highest first. **Every Act now item is a full `FindingCard`, never collapsed.** Fix this week items fill the cards up to 3 in total. The rest go into "and 2 more", a collapsible of compact rows: `StatusBadge`, package, `current → fixed`, project and path, and the `CommandBlock`.
Watching and Fine, and why each open with a heading at section size in sentence case and one muted sentence on what the section means. Their panel is a plain surface like the cards: no outline, no colored edge, content inset 20px.

3. **Watching:** a short list, grouped like Fine, and why. "No fix is out yet, or the risk isn't scored yet. We check every week and tell you when that changes." The reason at the right of each row is muted. Each package line shows the reason at the right ("No fix yet" or "Not scored yet").
4. **Fine, and why:** collapsed groups, one per rule: "Dev-only. Not shipped." and "Low exploit likelihood." The trigger shows the count of packages, muted. Section sentence: "These packages have advisories, but none needs your time this week." An open group starts with its reason in a muted line: dev-only "Used only to build and test, so they never reach your users."; low likelihood "Shipped, but each has under a 10% chance of being exploited in the next 30 days (EPSS), and none is on the known-exploited list." (the % comes from `EPSS_THRESHOLD`). When open, rows are grouped under the project name (mono, body size, medium weight, with its package count at the right; none for a pasted lockfile), 24px apart. Each package is a two-line row about 68px tall, with a divider between rows: first the name at body size, then the version muted, in mono; the low-likelihood group shows the highest EPSS % at the right and sorts by it, highest first. A package with no EPSS score shows "No EPSS score yet" and the severity. Below it, its advisories in mono, muted: the CVE ID when there is one, otherwise the OSV ID; at most 3, then "+N more". Each project shows its first 5 packages, then a borderless 32px bar "Show N more" with a chevron pointing down, in the text color, left edge on the package names; open, it reads "Show fewer" and the chevron points up (the chevron's 200ms turn; the rows appear at once); a project with 6 or fewer shows all of them.
5. **Changed since last week:** on Home and in the email. Hidden when there is no earlier scan. Not in the paste result.
6. **Proof footer:** each project scanned, with its hash and a muted line under it. Paste: "SHA-256 of the file you pasted. Check it with `shasum -a 256 <file>`." GitHub: "Git blob SHA of the lockfile at the scanned commit." Then the OSV, KEV and EPSS data times as absolute dates ("Mon 14 Dec, 09:00 UTC"), each project not scanned and why, and the data credits.

### Headline templates

Defined once in `src/core/`. Every email subject, including alerts, is "Quiet Deps: " + the headline, with no other change. Plurals: "1 thing / N things", "1 project / N projects". "M projects are fine" counts only scanned projects with no Act now, Fix this week or Watching items.

| Case | Headline (GitHub projects) | Headline (paste) |
|---|---|---|
| Act now, one item | "Act now: malicious package in api-server." / "Act now: known exploited vulnerability in api-server." | "Act now: malicious package in this lockfile." |
| Act now, several | "Act now: 2 issues in 2 projects." | "Act now: 2 issues in this lockfile." |
| Act now plus fixes | Act now headline + " 2 more things to fix." | Same |
| Things to fix | "1 thing to fix in api-server. 11 projects are fine." / "3 things to fix in 2 projects. 10 projects are fine." | "1 thing to fix in this lockfile." / "3 things to fix in this lockfile." |
| Only Watching | "Nothing to fix. 2 things are being watched in 1 project. 11 projects are fine." | "Nothing to fix. 2 things are being watched." |
| All clear | "All 12 projects are fine this week." | "Nothing to fix in this lockfile." |
| All clear, some not scanned | "12 of 13 projects are fine this week. 1 project not scanned." | — |
| Any other case with projects not scanned | Add " 1 project not scanned." to the end | — |
| No verdict | "No verdict this week." | — (the error sentence is the headline) |

"All N projects are fine" is used only when every project was scanned.

### States

| State | What the user sees |
|---|---|
| All clear | The headline, the collapsed "Fine" groups, and the proof. No celebration, no icon. |
| Checking (paste) | The loader and "Checking 412 packages against OSV.dev". Shown only if the check takes more than 150ms. Once shown, it stays for at least 400ms so it does not flash. |
| First scan (connect, or Home before the first scan ends) | The loader and the current step: "Reading lockfiles in 3 repos", then "Checking 1,204 packages". On `/connect` and Home the loader is centered in the space below the top bar. |
| First scan fails | "The first check didn't finish: we couldn't read lockfiles from GitHub." (or "…couldn't reach OSV.dev.") and "Try again". |
| Convex query loading | Nothing. No skeleton. Convex data arrives quickly. |
| No repos selected | "Quiet Deps can't see any repos yet." and a button to pick repos on GitHub. |
| Project not scanned | A line in the proof footer with the reason: "Unsupported lockfile (yarn.lock)", "No access. The repo was removed from the app." |
| Paste, OSV unreachable | "We couldn't reach OSV.dev. Nothing was checked. Try again." |
| Home, OSV unreachable | **No verdict.** "We couldn't reach OSV.dev, so there is no verdict this week. Try again." Below it, the last full verdict in `--text-muted`, headed "Last full verdict: Mon 14 Dec, 09:00 UTC". |
| KEV or EPSS data older than 72 hours | **No verdict.** "We couldn't load current exploit data (CISA KEV / EPSS), so there is no verdict. Try again." On Home, the last full verdict below it, as above. |
| Weekly email, no verdict | Subject "Quiet Deps: No verdict this week." Body: what failed, the date of the last full verdict, and "We'll try again tomorrow." The weekly job retries daily until it succeeds. Never an all-clear. |
| Daily alert run, data unavailable | Skip the run and send nothing. Alerts only add warnings, so a skipped run never sends false calm. The next run checks again. |
| Paste, unsupported but known file | "yarn.lock isn't supported yet. We read package-lock.json, pnpm-lock.yaml and uv.lock." (same for poetry.lock) |
| Paste, npm lockfileVersion 1 | "This package-lock.json is version 1. Run `npm install` with npm 7 or later to upgrade it." |
| Paste, not recognized | "This doesn't look like a package-lock.json, pnpm-lock.yaml or uv.lock file." |
| Email setting fails to save | The `Switch` goes back to its old position, and "Couldn't save. Try again." shows under it in an `aria-live="polite"` region. |
| Copy fails (clipboard blocked) | The icon stays Copy. The live region says "Couldn't copy. Select the text." |

## Voice

- Plain English, short sentences, specific numbers.
- "Probably fine", never "safe". "Fix this week", never "urgent".
- Status words, used everywhere (app, email, README): **Act now**, **Fix this week**, **Watching**, **Fine**.
- Name the reason: "Dev-only. Not shipped.", "EPSS 23%", "No fix yet".
- Commands are exact and copyable. Versions are always in the mono font.
- Dates are absolute ("Mon 14 Dec, 09:00 UTC"), not "3 days ago".
- No exclamation marks. No "Oops". Errors say what happened and what to do.

## Visual system

Tailwind v4 with tokens in `@theme`. Light and dark follow the system setting, with no toggle.

### Color

Warm neutral paper, ink text, one deep teal accent. Each status has a text color and a soft background. All text colors are measured at 5.4:1 or more on `--bg`, `--surface`, `--surface-2` and their soft background, in both modes (computed 2026-12-16).

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `oklch(0.985 0.004 85)` | `oklch(0.17 0.005 85)` | Page |
| `--surface` | `oklch(1 0 0)` | `oklch(0.205 0.005 85)` | Cards, paste box |
| `--surface-2` | `oklch(0.965 0.005 85)` | `oklch(0.235 0.005 85)` | Command blocks, hover |
| `--border` | `oklch(0.91 0.006 85)` | `oklch(0.29 0.006 85)` | Decorative hairlines (1px) on cards |
| `--border-control` | `oklch(0.62 0.008 85)` | `oklch(0.52 0.008 85)` | Paste box border, Switch track when off. 3.2:1 or more (WCAG 1.4.11) |
| `--text` | `oklch(0.24 0.01 85)` | `oklch(0.93 0.005 85)` | Body |
| `--text-muted` | `oklch(0.50 0.01 85)` | `oklch(0.70 0.008 85)` | Secondary text |
| `--accent` | `oklch(0.45 0.08 175)` | `oklch(0.78 0.08 175)` | Primary button, links, focus ring |
| `--on-accent` | `oklch(1 0 0)` | `oklch(0.17 0.005 85)` | Text on the primary button (7.1:1 light, 9.9:1 dark) |
| `--act-now` | `oklch(0.50 0.17 27)` | `oklch(0.75 0.13 27)` | Act now |
| `--fix-week` | `oklch(0.50 0.11 65)` | `oklch(0.80 0.11 65)` | Fix this week |
| `--watching` | `oklch(0.48 0.04 250)` | `oklch(0.76 0.04 250)` | Watching |
| `--fine` | `oklch(0.48 0.07 160)` | `oklch(0.78 0.07 160)` | Fine |

Soft backgrounds: the same hue at `L 0.965, C 0.02` (light) and `L 0.25, C 0.03` (dark).

### Status

| Status | Icon (Kubai) | Word | Color |
|---|---|---|---|
| Act now | Triangle alert | Act now | `--act-now` |
| Fix this week | Clock | Fix this week | `--fix-week` |
| Watching | Eye | Watching | `--watching` |
| Fine | Circle check | Fine | `--fine` |

### Type

- **Geist Sans** (variable) for UI and **Geist Mono** for commands, versions, purls and hashes. Both are OFL, self-hosted through Fontsource.
- Scale (size/line height): 13/18 meta, 15/24 body, 17/26 lead, 22/28 section, 32/38 headline, 44/48 landing hero.
- Below 480px wide: headline 26/32, hero 32/38.
- Headlines use weight 600 and `-0.02em` tracking. Body uses 400.
- `font-variant-numeric: tabular-nums` on all counts, versions and dates.
- `text-wrap: balance` on headlines and `pretty` on paragraphs.

### Space, shape, depth

- 4px base unit. Content column `max-width: 680px`, centered, with 24px side padding (16px below 480px). Section gap 48px, card padding 20px.
- Radius: 10px for cards, 8px for controls, 6px for badges and command blocks.
- Depth comes from 1px borders, not shadows. The account menu is the only thing that floats, so it has the only shadow token, `--shadow-popup`.
- Focus: a 2px `--accent` ring with a 2px offset, on `:focus-visible` only. It never animates.
- Hit targets: at least 36px for controls (WCAG 2.2 target size).

## Components

| Component | Built from | Used in |
|---|---|---|
| `Button` | native `<button>` + cva (`primary`, `secondary`, `ghost`; `sm`, `md`) | Everywhere |
| `StatusBadge` | span + cva per status: icon, word, color | Finding cards, compact rows |
| `Verdict` | our component | Paste result, Home |
| `FindingCard` | our component, after Beautiful UI's Recommendation Card | Needs action |
| `CommandBlock` | `<pre><code>` + copy `Button` | Finding cards, compact rows |
| `Collapsible` | Base UI Collapsible | "Fine, and why" groups, "and 2 more" |
| `ProofFooter` | `<dl>` in the mono font | Verdict, email |
| `PasteBox` | native `<textarea>` + native file `<input>`; accepts a dropped file | Landing |
| `Switch` | Base UI Switch | Email setting on Home |
| `TopBar` | `<nav>`: wordmark, sign-in `Button` or `AccountMenu` | Every screen |
| `AccountMenu` | Base UI Menu; trigger is a ghost `Button` with the avatar | Top bar, signed in |
| `Loader` | one Dot Matrix loader | Paste check, first scan |
| Icons | Kubai icons, line style, static | Status, copy |
| GitHub mark | GitHub's official logo, inline SVG | "Sign in with GitHub", "Install on GitHub" |

**`FindingCard`** shows: on Home, the project name first, in mono at body size and medium weight, so each card says where the problem is; then the package and `current → fixed` in mono, the reason ("EPSS 23%" or "Known exploited (CISA KEV)"), and the `CommandBlock`. The status shows only in its `StatusBadge`; the card is a plain surface with no outline and no colored edge. Each advisory reads: its summary in body text, then the reason ("EPSS 21%") and the OSV ID on one small line.

**`CommandBlock`** uses `white-space: pre` and `overflow-x: auto` with a visible scrollbar, so long commands and multi-line `overrides` snippets work. The copy button sits at the top right, with `aria-label="Copy command"`. A polite live region says "Copied".

**`PasteBox`**: on paste or drop, read the text, then replace the textarea with a summary row ("pnpm-lock.yaml · 2.1 MB · 412 packages") and a "Clear" button. A multi-MB lockfile is never rendered in the textarea. While a file is dragged over it: border `--accent` and the text "Drop the lockfile", with no motion. Files over 20 MB: "This file is too large to check in the browser." "Clear" removes the verdict at once and moves focus to the textarea.

## Libraries

| Need | Library | Why |
|---|---|---|
| Accessible primitives (collapsible, switch, menu) | [Base UI](https://base-ui.com) | Curated pick. Handles focus and aria |
| Variants and classes | [cva](https://cva.style) + [clsx](https://github.com/lukeed/clsx) | Curated pick. cva for `Button` and `StatusBadge`, clsx for the rest |
| Loader | [Dot Matrix](https://dotmatrix.zzzzshawn.cloud/) (one loader, copied into `src/components/`) | Your pick. The dot grid fits the calm, technical tone. License (checked 2026-12-16): custom proprietary; use in commercial products is allowed, but republishing or selling its components as standalone components is not. We use it inside the app only and never export it as a reusable component |
| Icons | [Kubai icons](https://icons.kubai.design/) (`kubai-icons-react` 0.27, MIT, React ≥ 18, checked on npm 2026-12-16) | Your pick. Every icon gets `trigger="none"`, so none animates. Icons used, all confirmed as exports: `TriangleAlert`, `Clock`, `Eye`, `CircleCheck`, `Copy`, `ChevronRight` |
| Patterns, not code | [Beautiful UI](https://www.beautifului.dev/) | Your pick. A gallery only, nothing to install. Reference for cards and code blocks |

**Not used, and why:**

- **React Email:** it needs a Convex Node action. Our email is one table-based template in `src/core/email-html.ts`, with inline hex colors and escaped text, so the scan renders it and unit tests check it.

- **motion (Framer Motion):** every planned animation is a CSS transition or a Base UI data attribute. Add it only when we need a spring, a gesture or a layout animation.
- **Sonner:** the only async actions (the email Switch, "Try again") show their errors in place. Add it when an action has no place on the page to report back.
- **Base UI Tooltip:** proof is visible text, and tooltips do not work on touch.
- **NumberFlow:** counts are data. They appear once and do not animate.
- **shiki:** commands are plain text. Mono is enough.
- **next-themes:** there is no theme toggle. `prefers-color-scheme` is enough.
- **pdfcn:** we make no PDF in v1. Revisit when users ask for a downloadable verdict report (for a client or EU CRA evidence). It then needs the Takumi or Forme renderer.

## Motion

Tokens (from the `animate` skill, not invented):

```css
--ease-out: cubic-bezier(0.23, 1, 0.32, 1);       /* entering, exiting, feedback */
--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);   /* moving on screen (Switch thumb) */
```

| Element | How often | Purpose | Spec |
|---|---|---|---|
| `Button` and the copy button | Tens per day | Feedback | `transform: scale(0.97)` on `:active`, 140ms `--ease-out` |
| Collapsible triggers | Occasional | Feedback | `:active` background `--surface-2`, instant. No scale, because the trigger is a full-width row and a scale would move its edges about 10px |
| Hover color (buttons, triggers, links) | Tens per day | Feedback | `background-color`, `color` 150ms `ease`, inside `@media (hover: hover) and (pointer: fine)` |
| Verdict appears after a paste | Occasional | Preventing a jarring change | Panel: `opacity 0 → 1` and `translateY(8px) → 0`, 240ms `--ease-out`, using `@starting-style`. Finding cards inside: `opacity` and `translateY(4px)`, same curve, `transition-delay` 0, 40, 70ms; cards after the third also use 70ms. The panel is keyed on the lockfile hash, so a new paste replays the entrance and the same paste does not. Nothing else staggers |
| Verdict leaves ("Clear" in the paste box) | Occasional | None | **No exit animation.** The verdict unmounts at once. A rare action does not justify exit lifecycle code |
| Loader → verdict | Occasional | State indication | The loader fades in, `opacity 0 → 1`, 150ms `--ease-out`, after the 150ms delay. It is removed at once when the verdict mounts; the verdict entrance covers the change |
| Verdict on Home | Weekly | Preventing a jarring change | The `@starting-style` entrance is scoped to `.verdict[data-enter]`. Home renders `<Verdict key={scanId} data-enter={scanId !== firstScanId \|\| undefined}>`, where `firstScanId` is the ID in the first query result. A new scan changes the key, the panel remounts, and `@starting-style` fires. First load and revisits render without `data-enter`, so they do not animate |
| Collapsible open and close | Occasional | Spatial consistency | `.panel { overflow: hidden; height: var(--collapsible-panel-height); transition: height 200ms var(--ease-out) }`, `.panel[data-starting-style], .panel[data-ending-style] { height: 0 }`, `.panel[data-ending-style] { transition-duration: 160ms }`. Height is allowed for collapsibles only |
| Copy → check | Occasional | State indication | `Copy` → `CircleCheck` crossfade with `opacity` and `filter: blur(2px)`: in 160ms, back out 120ms after 1.5s, `--ease-out`. This is the only icon motion in the app |
| Account menu open and close | Occasional | Spatial consistency | `opacity` and `scale(0.97) → 1` from `var(--transform-origin)` (the trigger), 160ms `--ease-out`; close 120ms |
| Switch | Rare | State indication | Thumb `transform: translateX()` and track `background-color`, both 160ms `--ease-in-out` (the thumb moves on screen; the track color moves with it) |
| Collapsible chevron | Occasional | State indication | Kubai `ChevronRight` (`trigger="none"`), rotated by our CSS: `transform: rotate(0 → 90deg)` 200ms `--ease-out`, close 160ms |
| Loader | During a check | State indication | The Dot Matrix loop, using only `opacity` and `transform`, so it stays smooth while the parser runs |
| Route changes | Often | None | **No animation** |
| Headlines, counts, versions, dates | Data | None | **Never animate** |

Rules:

- Animate only `transform`, `opacity`, `filter` (blur up to 2px), `color` and `background-color` (hover, 150ms `ease`; and the Switch track, above), and, for collapsibles, height. Never use `transition: all`.
- Exits are faster than entries.
- Icons are static (`trigger="none"`). The only icon motion is ours: the copy → check crossfade and the chevron rotation, both above.
- We have no keyboard shortcuts. Controls behave the same from the keyboard and the pointer. Focus rings are instant.
- **Reduced motion:** transform transitions become `0ms`, and elements still reach their final state (the Switch thumb still moves to "on"). The press scale is removed. No stagger. Collapsible height changes at once. The account menu only fades. Opacity fades stay, at 150ms or less. The loader becomes a static dot grid with its step text.

## Email

The email is the product. It is the same verdict as the app, made for email clients.

- One column, 560px wide. No images, no web fonts (a system font stack), no tracking pixels.
- **Colors are hex values, inlined by our template** (`src/core/email-html.ts`). Email clients drop CSS variables and do not support `oklch()`. They are the app's light tokens converted to hex (same hues). Add `<meta name="color-scheme" content="light">`. Measured contrast (2026-12-16): text 14.9:1, muted 5.4:1, accent 6.5:1, white on accent 7.2:1, and each status color 5.5:1 or more on bg, surface, surface-2 and its soft background:

  | Token | Hex | Token | Hex |
  |---|---|---|---|
  | bg | `#fbfaf8` | act-now / soft | `#b02b44` / `#ffefef` |
  | surface | `#ffffff` | fix-week / soft | `#8d543e` / `#fdf1eb` |
  | surface-2 | `#f5f3f1` | watching / soft | `#4d606c` / `#eaf5fc` |
  | border | `#e3e1df` | fine / soft | `#376a56` / `#e9f8f1` |
  | text | `#211f1c` | accent | `#0f6355` |
  | text-muted | `#66635f` | | |

- **Weekly digest.** Subject: "Quiet Deps: " + the headline. Preheader: the first finding, or "Nothing to do. 12 projects checked." Body, in the verdict order. The headline's first sentence is the heading and the rest a muted line under it, as in the app:
  - **Needs action:** every Act now item is a full card. Fix this week items fill the cards up to 3 in total; the rest are "and N more, see them in Quiet Deps" with a link to `/app`.
  - **Watching:** as in the app: a 17px heading with the package count and its sentence, then packages under their project, each a two-line row (name and version; then up to 3 advisory IDs, CVE first, then "+N more") with the reason at the right.
  - **Fine:** no collapsibles in email. "Fine, and why" and its sentence, then each group as a 15px heading with its package count and its reason, then its packages as in Watching (EPSS at the right, highest first), at most 10 packages per group, then "And N more packages in Quiet Deps". IDs never break across lines.
  - **Changed since last week:** one row per item: package, project, "Resolved" or "Withdrawn".
- **Immediate alert (rules 1 and 2).** Subject: "Quiet Deps: Act now: malicious package in api-server." (the headline template). One `FindingCard` per alert item and the proof. No Fine section.
- **No verdict.** See States: "Weekly email, no verdict".
- The `FindingCard` becomes a table: a white surface with a 1px neutral border, no colored edge. The status word is in its color and comes first. Each advisory: its summary, then the reason and the OSV ID on one small line. Commands use a mono font stack on `surface-2`.
- Preview: `pnpm emails <lockfile>...` checks the lockfiles live and writes the emails to `emails-preview/`. It sends nothing.
- **Status in email is the word plus color, with no icon** (no images). The status word always comes first in its row, so status never depends on color.
- A plain-text part is always sent with the HTML.
- Footer: the proof, "Change email settings", the data we read and store, the CC-BY credits, and **Unsubscribe**.
- One-click unsubscribe: `List-Unsubscribe` and `List-Unsubscribe-Post` headers (RFC 8058). Gmail and Yahoo require these for bulk senders.

## Accessibility

- WCAG 2.2 AA: text 4.5:1 (measured above) and control borders 3:1 (`--border-control`).
- Every control works with the keyboard. Base UI gives focus management and aria for the Collapsible and the Switch.
- One persistent `aria-live="polite"` region per page, outside `Verdict` (which remounts). It gets the headline when a verdict mounts after a paste or a scan, not on first load. In an error state it gets the error sentence. It never gets the whole verdict.
- The loader has `role="status"` and a text label.
- In the app, status has an icon, a word and a color. In email, a word and a color. Never color alone.
- Respect `prefers-reduced-motion` and `prefers-color-scheme`.

## Open questions

1. **Which loader.** `dotm-square-3` is the default. Choose another on the site if you prefer.
2. **The Dot Matrix CSS** imports `tw-animate-css` and shadcn's CSS in its example. Copy only the loader file and its CSS, and map its colors to our tokens. Do not take the whole shadcn setup. Confirm the loader animates only `opacity` and `transform`; if not, use our own 3×3 CSS dot grid.
3. **Custom headers in the Convex Resend component** (for one-click unsubscribe). Confirm in step 4.
