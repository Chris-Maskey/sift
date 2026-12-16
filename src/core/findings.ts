import { gt as pepGt, valid as pepValid } from "@renovatebot/pep440";
import { gt as semverGt, valid } from "semver";
import { type Fix, removeFix, upgradeFix } from "./commands.ts";
import { normalizePypiName } from "./purl.ts";
import { type Decision, decide } from "./rules.ts";
import type { Vuln } from "./sources.ts";
import type { Ecosystem, Manager, Package } from "./types.ts";

export type Finding = Decision & {
  pkg: Package;
  /** Canonical OSV ID of the merged group. */
  osvId: string;
  /** Every OSV ID and alias in the group. */
  ids: string[];
  summary: string;
  fixed?: string;
  epss?: number;
  severity?: string;
  fix?: Fix;
};

const SEVERITY_ORDER = ["CRITICAL", "HIGH", "MODERATE", "LOW"];
const rank = (id: string) => (id.startsWith("MAL-") ? 0 : id.startsWith("GHSA-") ? 1 : 2);

/** Group records that describe the same issue. Aliases are transitive, so this is union-find. */
export function groupByAlias(vulns: Vuln[]): Vuln[][] {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    const p = parent.get(x) ?? x;
    if (p === x) return x;
    const root = find(p);
    parent.set(x, root);
    return root;
  };
  for (const v of vulns) for (const alias of v.aliases) parent.set(find(alias), find(v.id));
  const groups = new Map<string, Vuln[]>();
  for (const v of vulns) groups.set(find(v.id), [...(groups.get(find(v.id)) ?? []), v]);
  return [...groups.values()];
}

const sameName = (ecosystem: Ecosystem, a: string, b: string) =>
  ecosystem === "PyPI" ? normalizePypiName(a) === normalizePypiName(b) : a === b;

/** a > b in the ecosystem's version scheme. False when either version is invalid (both libraries reject or throw on those). */
export function isGreater(ecosystem: Ecosystem, a: string, b: string): boolean {
  return ecosystem === "npm"
    ? valid(a) !== null && valid(b) !== null && semverGt(a, b)
    : pepValid(a) !== null && pepValid(b) !== null && pepGt(a, b);
}

/** The smallest fixed version above the current one, or undefined if no fix exists. */
export function smallestFix({ pkg, group }: { pkg: Package; group: Vuln[] }): string | undefined {
  return group
    .flatMap((v) => v.affected)
    .filter((a) => a.ecosystem === pkg.ecosystem && sameName(pkg.ecosystem, a.name, pkg.name))
    .flatMap((a) => a.fixed)
    .filter((v) => isGreater(pkg.ecosystem, v, pkg.version))
    .reduce<string | undefined>((min, v) => (min === undefined || isGreater(pkg.ecosystem, min, v) ? v : min), undefined);
}

export function buildFindings({ manager, packages, osv, vulns, kev, epss }: {
  manager: Manager;
  packages: Package[];
  /** OSV IDs per purl, from queryOsv. */
  osv: ReadonlyMap<string, { id: string }[]>;
  vulns: ReadonlyMap<string, Vuln>;
  kev: ReadonlySet<string>;
  epss: ReadonlyMap<string, number>;
}): Finding[] {
  return packages.flatMap((pkg) => {
    const records = (osv.get(pkg.purl) ?? []).flatMap(({ id }) => {
      const v = vulns.get(id);
      return v && !v.withdrawn ? [v] : [];
    });
    return groupByAlias(records).map((group) => {
      const ids = [...new Set(group.flatMap((v) => [v.id, ...v.aliases]))].sort();
      const osvId = group.map((v) => v.id).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))[0] ?? ids[0] ?? "";
      const cves = ids.filter((id) => id.startsWith("CVE-"));
      const scores = cves.flatMap((cve) => epss.get(cve) ?? []);
      const score = scores.length > 0 ? Math.max(...scores) : undefined;
      const severity = group.flatMap((v) => v.severity ?? []).sort((a, b) => SEVERITY_ORDER.indexOf(a) - SEVERITY_ORDER.indexOf(b))[0];
      const fixed = smallestFix({ pkg, group });
      const malicious = ids.some((id) => id.startsWith("MAL-"));
      const decision = decide({
        malicious,
        inKev: cves.some((cve) => kev.has(cve)),
        scope: pkg.scope,
        hasFix: fixed !== undefined,
        ...(score !== undefined ? { epss: score } : {}),
        ...(severity !== undefined ? { severity } : {}),
      });
      const fix: Fix | undefined =
        decision.bucket !== "act-now" && decision.bucket !== "fix-week" ? undefined
        : malicious ? removeFix({ manager, pkg })
        : fixed !== undefined ? upgradeFix({ manager, pkg, fixed })
        : { kind: "advice", text: "No fixed version yet. Consider removing or replacing it." };
      return {
        ...decision,
        pkg,
        osvId,
        ids,
        summary: group.map((v) => v.summary).find((s) => s !== "") ?? "",
        ...(fixed !== undefined ? { fixed } : {}),
        ...(score !== undefined ? { epss: score } : {}),
        ...(severity !== undefined ? { severity } : {}),
        ...(fix !== undefined ? { fix } : {}),
      };
    });
  });
}
