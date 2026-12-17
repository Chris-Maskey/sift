import type { Fix } from "./commands.ts";
import type { Finding } from "./findings.ts";
import { EPSS_THRESHOLD } from "./rules.ts";
import { ADVISORIES_SHOWN, type ActionItem, advisoryId, epssMetric, groupRows, maxEpss, plural, type Row, type Verdict, viaLine } from "./verdict.ts";

/** One scanned project and its verdict. `name` is how the user knows it: the repo, plus the folder for a nested lockfile. */
export type ProjectVerdict = { name: string; lockfile: string; blobSha: string; packages: number; verdict: Verdict };
export type NotScanned = { name: string; reason: string };
export type Proof = { checkedAt: string; projects: Omit<ProjectVerdict, "verdict">[]; notScanned: NotScanned[] };

/** Plain data for one email. The Convex Node action renders it to HTML; emailText renders the plain-text part. */
export type EmailAdvisory = { summary: string; reason: string; osvId: string };
export type EmailCard = { bucket: ActionItem["bucket"]; project: string; name: string; version: string; fixed?: string; advisories: EmailAdvisory[]; via: string; fix: Fix };
export type EmailRow = { project: string; name: string; version: string; osvId: string; note: string };
/** One package line: advisory IDs (CVE first) and a note at the right (EPSS, or why it is watched). */
export type EmailPackage = { name: string; version: string; ids: string[]; note: string };
/** Watching or a Fine group: packages under their project, at most MAX_FINE_ROWS in all. `count` counts packages. */
export type EmailGroup = { title: string; why: string; count: number; projects: { project: string; packages: EmailPackage[] }[]; more: number };

export type Email = { subject: string; preheader: string } & (
  | { kind: "weekly"; headline: string; cards: EmailCard[]; moreToFix: number; watching: EmailGroup[]; fine: EmailGroup[]; changed: EmailRow[]; proof: Proof }
  | { kind: "alert"; headline: string; cards: EmailCard[]; proof: Proof }
  | { kind: "no_verdict"; headline: string; reason: string; lastVerdictAt?: string }
);

type Item = ActionItem & { project: string };

const MAX_CARDS = 3;
const MAX_FINE_ROWS = 10;

/** The sentences that say what each section means; the app shows the same ones (docs/ui.md, Verdict layout). */
export const WATCHING_WHY = "No fix is out yet, or the risk isn't scored yet. We check every week and tell you when that changes.";
export const FINE_WHY = "These packages have advisories, but none needs your time this week.";
export const DEV_WHY = "Used only to build and test, so they never reach your users.";
export const LOW_WHY = `Shipped, but each has under a ${EPSS_THRESHOLD * 100}% chance of being exploited in the next 30 days (EPSS), and none is on the known-exploited list.`;
const subject = (headline: string) => `Quiet Deps: ${headline}`;
const where = (projects: string[]) => {
  const names = [...new Set(projects)];
  return names.length === 1 && names[0] !== undefined ? names[0] : plural(names.length, "project");
};
const items = (projects: ProjectVerdict[]): Item[] => projects.flatMap((p) => p.verdict.actions.map((a) => ({ ...a, project: p.name })));

/** "Act now" headline for GitHub projects (docs/ui.md, Headline templates). */
export function actNowHeadline(actNow: Item[]): string {
  const [only] = actNow;
  if (actNow.length === 1 && only) return `Act now: ${only.findings.some((f) => f.rule === 1) ? "malicious package" : "known exploited vulnerability"} in ${only.project}.`;
  return `Act now: ${plural(actNow.length, "issue")} in ${where(actNow.map((i) => i.project))}.`;
}

/** Weekly headline for GitHub projects (docs/ui.md, Headline templates). */
export function projectsHeadline({ projects, notScanned }: { projects: ProjectVerdict[]; notScanned: number }): string {
  const all = items(projects);
  const actNow = all.filter((i) => i.bucket === "act-now");
  const toFix = all.filter((i) => i.bucket === "fix-week");
  const watching = projects.flatMap((p) => p.verdict.watching.map(() => p.name));
  const fine = projects.filter((p) => p.verdict.actions.length === 0 && p.verdict.watching.length === 0).length;
  const fineTail = fine > 0 ? ` ${plural(fine, "project")} ${fine === 1 ? "is" : "are"} fine.` : "";
  const skipped = notScanned > 0 ? ` ${plural(notScanned, "project")} not scanned.` : "";

  if (actNow.length > 0) {
    const more = toFix.length > 0 ? ` ${toFix.length} more ${toFix.length === 1 ? "thing" : "things"} to fix.` : "";
    return actNowHeadline(actNow) + more + skipped;
  }
  if (toFix.length > 0) return `${plural(toFix.length, "thing")} to fix in ${where(toFix.map((i) => i.project))}.${fineTail}${skipped}`;
  if (watching.length > 0) {
    return `Nothing to fix. ${plural(watching.length, "thing")} ${watching.length === 1 ? "is" : "are"} being watched in ${plural(new Set(watching).size, "project")}.${fineTail}${skipped}`;
  }
  if (notScanned > 0) return `${fine} of ${plural(fine + notScanned, "project")} are fine this week.${skipped}`;
  return fine === 1 ? "Your project is fine this week." : `All ${fine} projects are fine this week.`;
}

const card = (item: Item): EmailCard => ({
  bucket: item.bucket,
  project: item.project,
  name: item.pkg.name,
  version: item.pkg.version,
  ...(item.fixed !== undefined ? { fixed: item.fixed } : {}),
  advisories: item.findings.map((f) => ({ summary: f.summary, reason: f.reason.replace(/\.$/, ""), osvId: f.osvId })),
  via: `${viaLine(item.pkg)}. ${item.pkg.scope === "prod" ? "Shipped." : "Dev-only."}`,
  fix: item.fix,
});

const rowsOf = (projects: ProjectVerdict[], pick: (v: Verdict) => Finding[]): Row[] => projects.flatMap((p) => pick(p.verdict).map((finding) => ({ project: p.name, finding })));
const reasons = (findings: Finding[]) => [...new Set(findings.map((f) => f.reason.replace(/\.$/, "")))].join(" · ");

/** Same grouping and order as the app: by project, then package; low-likelihood packages by EPSS, highest first. */
function group({ title, why, rows, note, byEpss = false }: { title: string; why: string; rows: Row[]; note: (findings: Finding[]) => string; byEpss?: boolean }): EmailGroup {
  let left = MAX_FINE_ROWS;
  let count = 0;
  const projects = [];
  for (const { project, packages } of groupRows(rows)) {
    count += packages.length;
    const sorted = byEpss ? [...packages].sort((a, b) => maxEpss(b.findings) - maxEpss(a.findings)) : packages;
    const shown = sorted.slice(0, left).map(({ pkg, findings }) => ({ name: pkg.name, version: pkg.version, ids: [...new Set(findings.map(advisoryId))], note: note(findings) }));
    left -= shown.length;
    if (shown.length > 0) projects.push({ project: project ?? "", packages: shown });
  }
  return { title, why, count, projects, more: count - (MAX_FINE_ROWS - left) };
}

const preheaderOf = (first: EmailCard | undefined, projects: number) =>
  first ? `${first.name} ${first.version}${first.fixed ? ` → ${first.fixed}` : ""} in ${first.project}. ${first.advisories[0] ? `${first.advisories[0].reason}. ${first.advisories[0].summary}` : ""}`.trim() : `Nothing to do. ${plural(projects, "project")} checked.`;

/** The weekly digest: every Act now item, Fix this week items up to 3 cards in total, then Watching, Fine and Changed. */
export function weeklyEmail({ projects, notScanned, changed, checkedAt }: { projects: ProjectVerdict[]; notScanned: NotScanned[]; changed: EmailRow[]; checkedAt: string }): Email {
  const all = items(projects);
  const actNow = all.filter((i) => i.bucket === "act-now");
  const toFix = all.filter((i) => i.bucket === "fix-week");
  const shown = [...actNow, ...toFix.slice(0, Math.max(0, MAX_CARDS - actNow.length))];
  const cards = shown.map(card);
  const headline = projectsHeadline({ projects, notScanned: notScanned.length });
  return {
    kind: "weekly",
    subject: subject(headline),
    preheader: preheaderOf(cards[0], projects.length),
    headline,
    cards,
    moreToFix: all.length - shown.length,
    watching: [
      group({ title: "Watching", why: WATCHING_WHY, rows: rowsOf(projects, (v) => v.watching), note: reasons }),
    ].filter((g) => g.count > 0),
    fine: [
      group({ title: "Dev-only. Not shipped.", why: DEV_WHY, rows: rowsOf(projects, (v) => v.fine.dev), note: () => "" }),
      group({ title: "Low exploit likelihood.", why: LOW_WHY, rows: rowsOf(projects, (v) => v.fine.lowLikelihood), note: epssMetric, byEpss: true }),
    ].filter((g) => g.count > 0),
    changed,
    proof: { checkedAt, projects: projects.map(({ verdict: _, ...p }) => p), notScanned },
  };
}

/** The immediate alert for new Act now items (rules 1 and 2). No Fine section. */
export function alertEmail({ projects, isNew, checkedAt }: { projects: ProjectVerdict[]; isNew: (project: string, finding: Finding) => boolean; checkedAt: string }): Email | undefined {
  const fresh = items(projects).filter((i) => i.bucket === "act-now" && i.findings.some((f) => f.bucket === "act-now" && isNew(i.project, f)));
  if (fresh.length === 0) return undefined;
  const headline = actNowHeadline(fresh);
  const cards = fresh.map(card);
  return { kind: "alert", subject: subject(headline), preheader: preheaderOf(cards[0], projects.length), headline, cards, proof: { checkedAt, projects: projects.map(({ verdict: _, ...p }) => p), notScanned: [] } };
}

const FAILED: Record<string, string> = {
  osv: "We couldn't reach OSV.dev, so there is no verdict this week.",
  kev: "We couldn't load current exploit data (CISA KEV / EPSS), so there is no verdict this week.",
  epss: "We couldn't load current exploit data (CISA KEV / EPSS), so there is no verdict this week.",
  github: "We couldn't read lockfiles from GitHub, so there is no verdict this week.",
};

/** Sent instead of a digest when a source failed. Never an all-clear (README, The email). */
export function noVerdictEmail({ failed, lastVerdictAt }: { failed: string; lastVerdictAt?: string }): Email {
  const headline = "No verdict this week.";
  const reason = FAILED[failed] ?? "Something went wrong on our side, so there is no verdict this week.";
  return { kind: "no_verdict", subject: subject(headline), preheader: reason, headline, reason, ...(lastVerdictAt !== undefined ? { lastVerdictAt } : {}) };
}

function fixText(fix: Fix): string[] {
  if (fix.kind === "advice") return [fix.text];
  if (fix.kind === "edit") return [`Add to ${fix.file}:`, fix.snippet];
  return [fix.command, ...(fix.fallback ? [`If it stays on the old version, add to ${fix.fallback.file}:`, fix.fallback.snippet] : [])];
}

const STATUS = { "act-now": "Act now", "fix-week": "Fix this week" } as const;
function groupText(g: EmailGroup): string[] {
  return [
    `${g.title} ${plural(g.count, "package")}`,
    g.why,
    ...g.projects.flatMap(({ project, packages }) => [`${project}:`, ...packages.map((pk) => `- ${pk.name} ${pk.version}${pk.note ? ` (${pk.note})` : ""}: ${pk.ids.slice(0, ADVISORIES_SHOWN).join(", ")}${pk.ids.length > ADVISORIES_SHOWN ? ` and ${pk.ids.length - ADVISORIES_SHOWN} more` : ""}`)]),
    ...(g.more > 0 ? [`And ${plural(g.more, "more package")} in Quiet Deps.`] : []),
    "",
  ];
}
const rowText = (r: EmailRow) => `- ${r.name}@${r.version} in ${r.project}: ${r.osvId}. ${r.note}`;

/** The plain-text part, always sent with the HTML (docs/ui.md, Email). */
export function emailText(email: Email, { appUrl, unsubscribeUrl }: { appUrl: string; unsubscribeUrl: string }): string {
  const out = [email.headline, ""];
  if (email.kind === "no_verdict") {
    out.push(email.reason);
    if (email.lastVerdictAt) out.push(`Last full verdict: ${email.lastVerdictAt}.`);
    out.push("We'll try again tomorrow.", "");
  } else {
    for (const c of email.cards) {
      out.push(`${STATUS[c.bucket]}: ${c.name} ${c.version}${c.fixed ? ` -> ${c.fixed}` : ""} in ${c.project}`, ...c.advisories.flatMap((a) => [...(a.summary ? [a.summary] : []), `${a.reason}. ${a.osvId}`]), c.via, ...fixText(c.fix), "");
    }
    if (email.kind === "weekly") {
      if (email.moreToFix > 0) out.push(`And ${email.moreToFix} more, see them in Quiet Deps: ${appUrl}/app`, "");
      for (const g of email.watching) out.push(...groupText(g));
      if (email.fine.length > 0) out.push("Fine, and why", FINE_WHY, "");
      for (const g of email.fine) out.push(...groupText(g));
      if (email.changed.length > 0) out.push("Changed since last week", ...email.changed.map(rowText), "");
    }
    out.push(`Checked ${email.proof.checkedAt}: ${email.proof.projects.map((p) => `${p.name} (${p.lockfile}, ${p.packages} packages, ${p.blobSha.slice(0, 7)})`).join(", ")}.`);
    for (const n of email.proof.notScanned) out.push(`Not scanned: ${n.name}. ${n.reason}`);
    out.push("");
  }
  out.push(
    "We read only lockfiles and store only package lists. Probably fine means no known exploit pressure, not proven safe.",
    "Advisory data from OSV.dev, including the GitHub Advisory Database and PyPA (CC-BY 4.0).",
    `Change email settings: ${appUrl}/app`,
    `Unsubscribe: ${unsubscribeUrl}`,
  );
  return out.join("\n");
}
