import { Resend, vEmailId } from "@convex-dev/resend";
import { v } from "convex/values";
import { checkPackages } from "../src/core/check.ts";
import { alertEmail, type Email, type EmailRow, emailText, type NotScanned, noVerdictEmail, type ProjectVerdict, weeklyEmail } from "../src/core/email.ts";
import { emailHtml } from "../src/core/email-html.ts";
import type { Finding } from "../src/core/findings.ts";
import { projectNames } from "../src/core/github.ts";
import { kevLookupFrom, SourceError } from "../src/core/sources.ts";
import { formatDate, summarize } from "../src/core/verdict.ts";
import { api, components, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { type ActionCtx, internalAction, internalMutation, internalQuery, type QueryCtx } from "./_generated/server";
import { bucketV, digestOutcomeV, ruleV } from "./schema";

/** testMode only delivers to Resend's test addresses. Set RESEND_TEST_MODE=false once the sending domain is verified. */
const resend = new Resend(components.resend, { testMode: process.env.RESEND_TEST_MODE !== "false" });
const BUCKET_ORDER = ["act-now", "fix-week", "watching", "fine"];
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** How the user knows a project: the repo name, plus the folder for a nested lockfile. */
type UserScan = { projects: ProjectVerdict[]; notScanned: NotScanned[]; newActNow: Set<string>; counts: number[]; failed?: string };

/**
 * Check every stored project against OSV, KEV and EPSS, update its findings and send email.
 * Weekly: one digest per user, or "no verdict" if any source failed (README, Data sources).
 * Daily: an alert for new Act now items, and the weekly digest again if last week had no verdict.
 * A daily run with failed data sends nothing: alerts only add warnings (docs/ui.md, States).
 */
export const run = internalAction({
  args: { kind: v.union(v.literal("weekly"), v.literal("daily")) },
  handler: async (ctx, { kind }) => {
    const now = Date.now();
    const kevLookup = kevLookupFrom({ lookup: (cves) => ctx.runQuery(api.kev.lookup, { cves }), now: () => now });
    const users = new Map<Id<"users">, UserScan>();

    for (const project of await ctx.runQuery(internal.scan.projects, {})) {
      const user = users.get(project.userId) ?? { projects: [], notScanned: [], newActNow: new Set(), counts: [0, 0, 0, 0, 0] };
      users.set(project.userId, user);
      // Old package lists would hide what changed in GitHub: no verdict instead (docs/ui.md, Never a wrong calm).
      if (project.syncFailed) user.failed ??= "github";
      if (project.status.kind === "not_scanned") {
        user.notScanned.push({ name: project.name, reason: project.status.reason });
        continue;
      }
      if (user.failed !== undefined) continue;
      try {
        const packages = await ctx.runQuery(internal.scan.packages, { projectId: project.projectId });
        const { findings } = await checkPackages({ manager: project.status.manager, packages, fetch, kevLookup, now: () => new Date(now) });
        const rows = uniqueRows(findings);
        const fresh = await ctx.runMutation(internal.scan.save, { projectId: project.projectId, now, findings: rows });
        for (const key of fresh) user.newActNow.add(`${project.name} ${key}`);
        const counts = [1, 2, 3, 4, 5].map((rule) => rows.filter((f) => f.rule === rule).length);
        counts.forEach((n, i) => { user.counts[i] = (user.counts[i] ?? 0) + n; });
        user.projects.push({ name: project.name, lockfile: project.path, blobSha: project.blobSha, packages: packages.length, verdict: summarize({ manager: project.status.manager, findings }) });
        console.log(JSON.stringify({ event: "scan.project", kind, projectId: project.projectId, rules: counts, newActNow: fresh.length }));
      } catch (error) {
        user.failed = error instanceof SourceError ? error.source : "internal";
        console.error(JSON.stringify({ event: "scan.failed", kind, projectId: project.projectId, failed: user.failed, message: String(error) }));
      }
    }

    for (const [userId, user] of users) {
      if (user.projects.length === 0 && user.failed === undefined) continue;
      await deliver(ctx, { kind, userId, user, now });
    }
  },
});

async function deliver(ctx: ActionCtx, { kind, userId, user, now }: { kind: "weekly" | "daily"; userId: Id<"users">; user: UserScan; now: number }) {
  if (kind === "daily" && user.failed !== undefined) return;
  const account = await ctx.runQuery(internal.scan.account, { userId, since: now - WEEK_MS });
  if (!account) return;
  const checkedAt = formatDate(now);
  const send = async (email: Email) => {
    if (account.unsubscribedAt !== undefined) return undefined;
    const appUrl = process.env.APP_URL;
    if (!appUrl) throw new Error("Set APP_URL (the web app's origin) in the Convex environment.");
    const unsubscribeUrl = `${process.env.CONVEX_SITE_URL}/unsubscribe?token=${encodeURIComponent(account.unsubscribeToken)}`;
    const urls = { appUrl, unsubscribeUrl };
    return resend.sendEmail(ctx, {
      from: process.env.EMAIL_FROM ?? "Quiet Deps <onboarding@resend.dev>",
      to: account.email,
      subject: email.subject,
      html: emailHtml(email, urls),
      text: emailText(email, urls),
      // One-click unsubscribe (RFC 8058).
      headers: [{ name: "List-Unsubscribe", value: `<${unsubscribeUrl}>` }, { name: "List-Unsubscribe-Post", value: "List-Unsubscribe=One-Click" }],
      idempotencyKey: `${email.kind}:${userId}:${now}`,
    });
  };

  if (user.failed !== undefined) {
    const email = noVerdictEmail({ failed: user.failed, ...(account.lastVerdictAt !== undefined ? { lastVerdictAt: formatDate(account.lastVerdictAt) } : {}) });
    const emailId = await send(email);
    await ctx.runMutation(internal.scan.saveDigest, { userId, now, outcome: { kind: "no_verdict", failed: user.failed }, ...(emailId ? { emailId } : {}) });
    return;
  }

  // The weekly job retries daily until it succeeds (docs/ui.md, States).
  if (kind === "weekly" || account.lastOutcome === "no_verdict") {
    const allClear = user.projects.every((p) => p.verdict.actions.length === 0 && p.verdict.watching.length === 0);
    const email = weeklyEmail({ projects: user.projects, notScanned: user.notScanned, changed: account.changed, checkedAt });
    const emailId = allClear && !account.allClearEmails ? undefined : await send(email);
    await ctx.runMutation(internal.scan.saveDigest, { userId, now, outcome: { kind: "verdict", projects: user.projects.length, counts: user.counts }, ...(emailId ? { emailId } : {}) });
    return;
  }

  const alert = alertEmail({ projects: user.projects, isNew: (project, f) => user.newActNow.has(`${project} ${f.pkg.purl} ${f.osvId}`), checkedAt });
  if (alert) await send(alert);
}

/** One row per package and OSV ID. Two copies of one package version keep the most urgent result. */
function uniqueRows(findings: Finding[]) {
  const rows = new Map<string, Pick<Finding, "osvId" | "rule" | "bucket" | "reason"> & { purl: string; name: string; version: string }>();
  for (const f of [...findings].sort((a, b) => BUCKET_ORDER.indexOf(a.bucket) - BUCKET_ORDER.indexOf(b.bucket))) {
    const key = `${f.pkg.purl} ${f.osvId}`;
    if (!rows.has(key)) rows.set(key, { purl: f.pkg.purl, name: f.pkg.name, version: f.pkg.version, osvId: f.osvId, rule: f.rule, bucket: f.bucket, reason: f.reason });
  }
  return [...rows.values()];
}

export const projects = internalQuery({
  args: {},
  handler: async (ctx) => {
    const byUser = new Map<Id<"users">, { project: Doc<"projects">; syncFailed: boolean }[]>();
    // shortcut: reads every project in one query; page it before ~30,000 projects (the read limit).
    for (const project of await ctx.db.query("projects").collect()) {
      const installation = await ctx.db.get("installations", project.installationId);
      if (!installation) continue;
      const list = byUser.get(installation.userId) ?? [];
      list.push({ project, syncFailed: installation.syncFailedAt !== undefined });
      byUser.set(installation.userId, list);
    }
    return [...byUser].flatMap(([userId, list]) => {
      const names = projectNames(list.map(({ project }) => project));
      return list.map(({ project, syncFailed }, i) => ({ projectId: project._id, userId, syncFailed, name: names[i] ?? project.repo, path: project.path, blobSha: project.blobSha, status: project.status }));
    });
  },
});

/** A project's stored package list, as the core's Package type. */
export async function projectPackages(ctx: QueryCtx, projectId: Id<"projects">) {
  return (await ctx.db.query("packages").withIndex("by_project", (q) => q.eq("projectId", projectId)).collect()).map(
    ({ _id, _creationTime, projectId: _, ...pkg }) => pkg,
  );
}

export const packages = internalQuery({
  args: { projectId: v.id("projects") },
  handler: (ctx, { projectId }) => projectPackages(ctx, projectId),
});

/** Every project of one user, across their installations. */
export async function userProjects(ctx: QueryCtx, userId: Id<"users">): Promise<Doc<"projects">[]> {
  const projects: Doc<"projects">[] = [];
  for (const installation of await ctx.db.query("installations").withIndex("by_user", (q) => q.eq("userId", userId)).collect()) {
    projects.push(...(await ctx.db.query("projects").withIndex("by_installation_repo_path", (q) => q.eq("installationId", installation._id)).collect()));
  }
  return projects;
}

/** What sending needs about a user: address, settings, the last digest, and findings resolved this week. */
export const account = internalQuery({
  args: { userId: v.id("users"), since: v.number() },
  handler: async (ctx, { userId, since }) => {
    const user = await ctx.db.get("users", userId);
    if (!user) return null;
    const recent = await ctx.db.query("digests").withIndex("by_user", (q) => q.eq("userId", userId)).order("desc").take(10);
    const changed: EmailRow[] = [];
    const projects = await userProjects(ctx, userId);
    const names = projectNames(projects);
    for (const [i, project] of projects.entries()) {
      const resolved = await ctx.db.query("findings").withIndex("by_project", (q) => q.eq("projectId", project._id).gte("resolvedAt", since)).collect();
      // shortcut: a withdrawn OSV record also shows as "Resolved"; track withdrawn records when the vulns cache exists.
      for (const f of resolved) changed.push({ project: names[i] ?? project.repo, name: f.name, version: f.version, osvId: f.osvId, note: "Resolved" });
    }
    return {
      email: user.email,
      allClearEmails: user.allClearEmails,
      unsubscribeToken: user.unsubscribeToken,
      unsubscribedAt: user.unsubscribedAt,
      lastOutcome: recent[0]?.outcome.kind,
      lastVerdictAt: recent.find((d) => d.outcome.kind === "verdict")?.createdAt,
      changed,
    };
  },
});

/** Update a project's open findings. Returns the keys (purl and OSV ID) that became Act now in this scan. */
export const save = internalMutation({
  args: {
    projectId: v.id("projects"),
    now: v.number(),
    findings: v.array(v.object({ purl: v.string(), name: v.string(), version: v.string(), osvId: v.string(), rule: ruleV, bucket: bucketV, reason: v.string() })),
  },
  handler: async (ctx, { projectId, now, findings }) => {
    const open = await ctx.db.query("findings").withIndex("by_project", (q) => q.eq("projectId", projectId).eq("resolvedAt", undefined)).collect();
    const byKey = new Map(open.map((row) => [`${row.purl} ${row.osvId}`, row]));
    const newActNow: string[] = [];
    for (const f of findings) {
      const key = `${f.purl} ${f.osvId}`;
      const row = byKey.get(key);
      byKey.delete(key);
      if (f.bucket === "act-now" && row?.bucket !== "act-now") newActNow.push(key);
      if (!row) await ctx.db.insert("findings", { projectId, ...f, firstSeen: now });
      else if (row.rule !== f.rule || row.bucket !== f.bucket || row.reason !== f.reason) await ctx.db.patch("findings", row._id, f);
    }
    for (const row of byKey.values()) await ctx.db.patch("findings", row._id, { resolvedAt: now });
    await ctx.db.patch("projects", projectId, { lastScannedAt: now });
    return newActNow;
  },
});

export const saveDigest = internalMutation({
  args: { userId: v.id("users"), now: v.number(), outcome: digestOutcomeV, emailId: v.optional(vEmailId) },
  handler: async (ctx, { now, ...digest }) => {
    await ctx.db.insert("digests", { ...digest, createdAt: now });
  },
});
