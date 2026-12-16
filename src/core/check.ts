import { buildFindings, type Finding } from "./findings.ts";
import { parseLockfile } from "./lockfile.ts";
import { fetchEpss, fetchVulns, queryOsv, type Vuln } from "./sources.ts";
import type { Manager, Package, ParseResult } from "./types.ts";

export type CheckResult =
  | { kind: "ok"; manager: Manager; packages: Package[]; findings: Finding[]; checkedAt: string }
  | Exclude<ParseResult, { kind: "ok" }>;

/**
 * Lockfile text to findings. `kevLookup` returns which of the given CVEs are in KEV; the caller
 * owns the KEV refresh and the 72-hour freshness rule, and throws a SourceError when stale.
 * Any source error throws: the caller shows "no verdict", never a partial one.
 */
export async function checkLockfile({ text, filename, fetch, kevLookup, cache, now = () => new Date() }: {
  text: string;
  filename?: string;
  fetch: typeof globalThis.fetch;
  kevLookup: (cves: string[]) => Promise<ReadonlySet<string>>;
  cache?: ReadonlyMap<string, Vuln>;
  now?: () => Date;
}): Promise<CheckResult> {
  const parsed = parseLockfile({ text, ...(filename !== undefined ? { filename } : {}) });
  if (parsed.kind !== "ok") return parsed;
  const { manager, packages } = parsed;

  // Sorted, so the same package set always sends the same request.
  const osv = await queryOsv({ fetch, purls: [...new Set(packages.map((p) => p.purl))].sort() });
  const vulns = await fetchVulns({ fetch, refs: [...osv.values()].flat(), ...(cache ? { cache } : {}) });
  const cves = [...vulns.values()].flatMap((v) => [v.id, ...v.aliases]).filter((id) => id.startsWith("CVE-"));
  const [epss, kev] = cves.length > 0 ? await Promise.all([fetchEpss({ fetch, cves }), kevLookup([...new Set(cves)])]) : [new Map<string, number>(), new Set<string>()];

  const findings = buildFindings({ manager, packages, osv, vulns, kev, epss });
  return { kind: "ok", manager, packages, findings, checkedAt: now().toISOString() };
}
