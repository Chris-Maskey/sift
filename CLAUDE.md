# Quiet Deps

A weekly verdict email on dependency vulnerabilities for solo developers. Read `README.md` for the design, `docs/ui.md` for UI, motion and email, and `docs/adr/` for the decisions. `README.md` is correct where it differs from `reports/`.

## Rules

- `src/core/` is plain TypeScript. It imports nothing from `convex/`, Convex packages or the DOM.
- Never store lockfile contents or any repo file. Store only the package list (purl, scope, direct, parents) and the blob SHA. See ADR 0002.
- Never request GitHub write permissions or the OAuth `repo` scope.
- No LLM decides or writes a verdict.
- The OSV ID is the canonical key. Merge duplicates on `aliases` only.
- Parsers for OSV, KEV and EPSS must accept unknown fields.
- Keep `EPSS_THRESHOLD` as one named constant.
- Malware (`MAL-`) ignores scope.
- Tests use fixture lockfiles and recorded API responses. Tests make no network calls.
- Build in the order in `README.md`. Do not start a layer until the one before it works end to end.
- UI: follow `docs/ui.md`. No libraries outside its Libraries table, no animation outside its Motion table, and headlines come only from the templates in `src/core/`.

## Commands

- `pnpm test`: offline tests (Vitest). `pnpm typecheck`: `tsc`.
- `pnpm check <lockfile>`: live verdict from OSV.dev, CISA KEV and FIRST EPSS. Add `--record <name>` to refresh `src/core/fixtures/http/<name>.json`.
- Fixture lockfiles in `src/core/fixtures/` come from the real tools (npm 11, pnpm 8 and 10, uv). Regenerate them with the tools; never hand-edit them.

<!-- BEGIN:convex-agent-rules -->

## This is NOT the Convex you know

<!-- prettier-ignore -->
This version of Convex may differ from your training data: APIs, conventions and
recommended components may all have changed. Before writing any Convex code,
read `node_modules/convex/docs/what-to-use-when.md` first, then the relevant
guide in `node_modules/convex/docs/`. They match the installed version.

`node_modules/convex/docs/index.md` lists every page.

`npx convex dev` adds this block back if it's removed, so commit it with your
work.

<!-- To turn this off, run npx convex ai-files disable. -->
<!-- END:convex-agent-rules -->
