import { type Fix, removeFix, upgradeFix } from "./commands.ts";
import { type Finding, isGreater } from "./findings.ts";
import type { Manager, Package } from "./types.ts";

/** One card in "Needs action": every act-now and fix-week finding of one package. */
export type ActionItem = {
  pkg: Package;
  bucket: "act-now" | "fix-week";
  findings: Finding[];
  /** The highest fixed version across the findings, so one upgrade fixes them all. */
  fixed?: string;
  fix: Fix;
};

export type Verdict = {
  headline: string;
  actions: ActionItem[];
  watching: Finding[];
  fine: { dev: Finding[]; lowLikelihood: Finding[] };
};

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "Wed 16 Dec, 17:56 UTC", for proof footers in the app and in email. */
export const formatDate = (value: string | number) =>
  `${new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" }).format(new Date(value))} UTC`;

/** How the package gets into the project: "Direct dependency" or "Comes in through axios". */
export function viaLine(pkg: Package): string {
  return pkg.direct ? "Direct dependency" : `Comes in through ${[...new Set(pkg.parents.map((p) => p.name))].join(", ") || "another package"}`;
}

function actionItems(manager: Manager, findings: Finding[]): ActionItem[] {
  const byPackage = new Map<string, Finding[]>();
  for (const f of findings) {
    if (f.bucket === "act-now" || f.bucket === "fix-week") byPackage.set(f.pkg.purl, [...(byPackage.get(f.pkg.purl) ?? []), f]);
  }
  const items = [...byPackage.values()].flatMap((group): ActionItem[] => {
    const [first] = group;
    if (!first) return [];
    const { pkg } = first;
    const fixes = group.map((f) => f.fixed);
    const fixed = fixes.every((v) => v !== undefined)
      ? fixes.reduce<string | undefined>((max, v) => (max === undefined || isGreater(pkg.ecosystem, v, max) ? v : max), undefined)
      : undefined;
    const fix: Fix = group.some((f) => f.rule === 1) ? removeFix({ manager, pkg })
      : fixed !== undefined ? upgradeFix({ manager, pkg, fixed })
      : { kind: "advice", text: "No fixed version yet. Consider removing or replacing it." };
    return [{ pkg, bucket: group.some((f) => f.bucket === "act-now") ? "act-now" : "fix-week", findings: group, ...(fixed !== undefined ? { fixed } : {}), fix }];
  });
  const topEpss = (item: ActionItem) => Math.max(0, ...item.findings.map((f) => f.epss ?? 0));
  // Act now first, then by exploit likelihood, highest first.
  return items.sort((a, b) => (a.bucket === b.bucket ? topEpss(b) - topEpss(a) : a.bucket === "act-now" ? -1 : 1));
}

/** Headline templates for a pasted lockfile (docs/ui.md, Headline templates). */
export function pasteHeadline(actions: ActionItem[], watching: number): string {
  const actNow = actions.filter((a) => a.bucket === "act-now");
  const toFix = actions.length - actNow.length;
  if (actNow.length > 0) {
    const [only] = actNow;
    const head = actNow.length > 1 || !only
      ? `Act now: ${plural(actNow.length, "issue")} in this lockfile.`
      : `Act now: ${only.findings.some((f) => f.rule === 1) ? "malicious package" : "known exploited vulnerability"} in this lockfile.`;
    return toFix > 0 ? `${head} ${toFix} more ${toFix === 1 ? "thing" : "things"} to fix.` : head;
  }
  if (toFix > 0) return `${plural(toFix, "thing")} to fix in this lockfile.`;
  if (watching > 0) return `Nothing to fix. ${plural(watching, "thing")} ${watching === 1 ? "is" : "are"} being watched.`;
  return "Nothing to fix in this lockfile.";
}

export function summarize({ manager, findings }: { manager: Manager; findings: Finding[] }): Verdict {
  const actions = actionItems(manager, findings);
  const watching = findings.filter((f) => f.bucket === "watching");
  return {
    headline: pasteHeadline(actions, watching.length),
    actions,
    watching,
    fine: {
      dev: findings.filter((f) => f.bucket === "fine" && f.rule === 3),
      lowLikelihood: findings.filter((f) => f.bucket === "fine" && f.rule === 5),
    },
  };
}

/** A finding with the project it was found in (none for a pasted lockfile). */
export type Row = { project?: string; finding: Finding };
export type PackageRow = { key: string; pkg: Finding["pkg"]; findings: Finding[] };
export type ProjectBlock = { project: string | undefined; packages: PackageRow[] };

/** Rows grouped by project, then by package@version, in first-seen order. */
export function groupRows(rows: Row[]): ProjectBlock[] {
  const blocks = new Map<string, ProjectBlock>();
  for (const { project, finding } of rows) {
    const block = blocks.get(project ?? "") ?? { project, packages: [] };
    blocks.set(project ?? "", block);
    const key = `${finding.pkg.name}@${finding.pkg.version}`;
    const row = block.packages.find((r) => r.key === key);
    if (row) row.findings.push(finding);
    else block.packages.push({ key, pkg: finding.pkg, findings: [finding] });
  }
  return [...blocks.values()];
}

export const maxEpss = (findings: Finding[]) => Math.max(...findings.map((f) => f.epss ?? -1));
const percent = (value: number) => `${(value * 100).toFixed(value < 0.1 ? 1 : 0)}%`;

/** The highest EPSS of a package's advisories; with no score, the severity (docs/ui.md, Verdict layout). */
export function epssMetric(findings: Finding[]): string {
  const top = maxEpss(findings);
  if (top >= 0) return `EPSS ${percent(top)}`;
  const severity = findings.find((f) => f.severity)?.severity?.toLowerCase();
  return severity ? `No EPSS score yet · ${severity}` : "No EPSS score yet";
}

/** CVE IDs first, as people search for them; otherwise the OSV ID. */
/** Advisory IDs shown per package before "+N more", in the app and the email. */
export const ADVISORIES_SHOWN = 3;

export const advisoryId = (f: Finding) => f.ids.find((id) => id.startsWith("CVE-")) ?? f.osvId;

/**
 * The page shows a headline's first sentence large and the rest under it; the email subject keeps the whole.
 * Splits at the first ". " (GitHub repo names have no spaces, so a name can't end a sentence early).
 */
export function splitHeadline(headline: string): [lead: string, rest: string] {
  const at = headline.indexOf(". ");
  return at === -1 ? [headline, ""] : [headline.slice(0, at + 1), headline.slice(at + 2)];
}
