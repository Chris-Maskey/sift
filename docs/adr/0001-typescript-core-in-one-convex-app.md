# 0001: TypeScript core in one Convex app

- Status: accepted
- Date: 2026-12-16

## Context

Quiet Deps parses lockfiles, matches packages against OSV.dev, joins CISA KEV and EPSS, applies five verdict rules, and sends a weekly email. The same parser and rules must run in two places: the browser (the paste box) and the server (the weekly cron).

The load is network-bound. At 100,000 users with 10 repos each, a weekly scan is about 2 lockfiles per second. Parsing takes milliseconds in any language. The time goes to the GitHub, OSV and EPSS APIs. The OSV API compares versions on its side, so we write no version-range logic.

## Decision

1. **Build from scratch.** Do not reuse or port the earlier Go/Python OSV/EPSS/KEV lookup project. Use our own fixture lockfiles and recorded API responses to check results.
2. **TypeScript core** in `src/core/`. It imports nothing from Convex or the DOM, so the browser and Convex run the same code.
3. **One Convex app** in one repo. No pnpm workspace and no second service.
4. **Email through the Convex Resend component.**
5. **npm, pnpm and uv lockfiles are all supported from the start.**
6. **`EPSS_THRESHOLD = 0.10`** as one named constant. **The all-clear email is on by default.**

## Alternatives considered

- **Go engine first (design A).** One engine for a CLI, a GitHub Action and a scan worker. It has the best domain libraries (OSV-SCALIBR, OSV version comparison, govulncheck). Rejected for now: it needs two deployments and two languages, and the browser would load a large WASM build or send the lockfile to a server. The hosted email is the product; a CLI is an extra.
- **Rust.** Fastest, with small WASM. Rejected: thin domain libraries and slower development, for speed this product does not need.
- **Python.** Rejected: no advantage for this work, weak for distribution, and it cannot run in the browser or Convex.

## Consequences

- One deployment, one language, and one parser for the browser and the server.
- Better scaling comes from design, not language: skip unchanged blob SHAs, query each unique purl once per cycle, and cache OSV records by `modified`.
- Add Go only when one of these is a real need: a local OSV mirror (we then compare versions ourselves), lockfile formats beyond npm, pnpm and uv (through OSV-SCALIBR), govulncheck reachability, or a CLI or GitHub Action. If the rules must then run in Go too, move them in one step. Do not keep two copies.
