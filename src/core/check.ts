import { buildFindings, type Finding } from "./findings.ts";
import { parseLockfile } from "./lockfile.ts";
import { fetchEpss, fetchVulns, queryOsv, type Vuln } from "./sources.ts";
import type { Manager, Package, ParseResult } from "./types.ts";

export type CheckResult =
  | { kind: "ok"; manager: Manager; packages: Package[]; findings: Finding[]; checkedAt: string }
  | Exclude<ParseResult, { kind: "ok" }>;

type Sources = {
  fetch: typeof globalThis.fetch;
  /** Returns which of the given CVEs are in KEV. The caller owns the 72-hour rule and throws a SourceError when stale. */
  kevLookup: (cves: string[]) => Promise<ReadonlySet<string>>;
  cache?: ReadonlyMap<string, Vuln>;
  now?: () => Date;
};

/**
 * Lockfile text to findings. Any source error throws: the caller shows "no verdict", never a partial one.
 */
export async function checkLockfile({ text, filename, ...sources }: Sources & { text: string; filename?: string }): Promise<CheckResult> {
  const parsed = parseLockfile({ text, ...(filename !== undefined ? { filename } : {}) });
  if (parsed.kind !== "ok") return parsed;
  return { kind: "ok", manager: parsed.manager, packages: parsed.packages, ...(await checkPackages({ ...sources, manager: parsed.manager, packages: parsed.packages })) };
}

/** A parsed package list to findings. The weekly scan calls this on stored package lists. */
export async function checkPackages({ manager, packages, fetch, kevLookup, cache, now = () => new Date() }: Sources & {
  manager: Manager;
  packages: Package[];
}): Promise<{ findings: Finding[]; checkedAt: string }> {
  // Sorted, so the same package set always sends the same request.
  const osv = await queryOsv({ fetch, purls: [...new Set(packages.map((p) => p.purl))].sort() });
  const vulns = await fetchVulns({ fetch, refs: [...osv.values()].flat(), ...(cache ? { cache } : {}) });
  const cves = [...vulns.values()].flatMap((v) => [v.id, ...v.aliases]).filter((id) => id.startsWith("CVE-"));
  const [epss, kev] = cves.length > 0 ? await Promise.all([fetchEpss({ fetch, cves }), kevLookup([...new Set(cves)])]) : [new Map<string, number>(), new Set<string>()];

  return { findings: buildFindings({ manager, packages, osv, vulns, kev, epss }), checkedAt: now().toISOString() };
}
