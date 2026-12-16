import { v } from "convex/values";
import { checkPackages } from "../src/core/check.ts";
import type { Finding } from "../src/core/findings.ts";
import { kevLookupFrom, SourceError } from "../src/core/sources.ts";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { bucketV, digestOutcomeV, ruleV } from "./schema";

const BUCKET_ORDER = ["act-now", "fix-week", "watching", "fine"];

/**
 * Check every stored project against OSV, KEV and EPSS and update its findings.
 * Weekly: also write one digest per user (step 4 sends it). Daily: only the findings,
 * so new Act now items can be alerted at once (step 4).
 * A user with any failed project gets "no verdict", never a partial one (README, Data sources).
 */
export const run = internalAction({
  args: { kind: v.union(v.literal("weekly"), v.literal("daily")) },
  handler: async (ctx, { kind }) => {
    const now = Date.now();
    const kevLookup = kevLookupFrom({ lookup: (cves) => ctx.runQuery(api.kev.lookup, { cves }), now: () => now });
    const users = new Map<Id<"users">, { projects: number; counts: number[]; failed?: string }>();

    for (const project of await ctx.runQuery(internal.scan.projects, {})) {
      const user = users.get(project.userId) ?? { projects: 0, counts: [0, 0, 0, 0, 0] };
      users.set(project.userId, user);
      if (user.failed !== undefined) continue;
      try {
        const packages = await ctx.runQuery(internal.scan.packages, { projectId: project.projectId });
        const { findings } = await checkPackages({ manager: project.manager, packages, fetch, kevLookup, now: () => new Date(now) });
        const rows = uniqueRows(findings);
        const newActNow = await ctx.runMutation(internal.scan.save, { projectId: project.projectId, now, findings: rows });
        const counts = [1, 2, 3, 4, 5].map((rule) => rows.filter((f) => f.rule === rule).length);
        counts.forEach((n, i) => { user.counts[i] = (user.counts[i] ?? 0) + n; });
        user.projects++;
        console.log(JSON.stringify({ event: "scan.project", kind, projectId: project.projectId, rules: counts, newActNow }));
      } catch (error) {
        user.failed = error instanceof SourceError ? error.source : "internal";
        console.error(JSON.stringify({ event: "scan.failed", kind, projectId: project.projectId, failed: user.failed, message: String(error) }));
      }
    }

    if (kind === "weekly") {
      await ctx.runMutation(internal.scan.saveDigests, {
        now,
        digests: [...users].map(([userId, { projects, counts, failed }]) => ({
          userId,
          outcome: failed !== undefined ? { kind: "no_verdict" as const, failed } : { kind: "verdict" as const, projects, counts },
        })),
      });
    }
  },
});

/** One row per package and OSV ID. Two copies of one package version keep the most urgent result. */
function uniqueRows(findings: Finding[]) {
  const rows = new Map<string, Pick<Finding, "osvId" | "rule" | "bucket" | "reason"> & { purl: string }>();
  for (const f of [...findings].sort((a, b) => BUCKET_ORDER.indexOf(a.bucket) - BUCKET_ORDER.indexOf(b.bucket))) {
    const key = `${f.pkg.purl} ${f.osvId}`;
    if (!rows.has(key)) rows.set(key, { purl: f.pkg.purl, osvId: f.osvId, rule: f.rule, bucket: f.bucket, reason: f.reason });
  }
  return [...rows.values()];
}

export const projects = internalQuery({
  args: {},
  handler: async (ctx) => {
    const result = [];
    // shortcut: reads every project in one query; page it before ~30,000 projects (the read limit).
    for (const project of await ctx.db.query("projects").collect()) {
      if (project.status.kind !== "ok") continue;
      const installation = await ctx.db.get("installations", project.installationId);
      if (installation) result.push({ projectId: project._id, userId: installation.userId, manager: project.status.manager });
    }
    return result;
  },
});

export const packages = internalQuery({
  args: { projectId: v.id("projects") },
  handler: async (ctx, { projectId }) =>
    (await ctx.db.query("packages").withIndex("by_project", (q) => q.eq("projectId", projectId)).collect()).map(
      ({ _id, _creationTime, projectId: _, ...pkg }) => pkg,
    ),
});

/** Update a project's open findings. Returns how many findings became Act now in this scan. */
export const save = internalMutation({
  args: {
    projectId: v.id("projects"),
    now: v.number(),
    findings: v.array(v.object({ purl: v.string(), osvId: v.string(), rule: ruleV, bucket: bucketV, reason: v.string() })),
  },
  handler: async (ctx, { projectId, now, findings }) => {
    const open = await ctx.db.query("findings").withIndex("by_project", (q) => q.eq("projectId", projectId).eq("resolvedAt", undefined)).collect();
    const byKey = new Map(open.map((row) => [`${row.purl} ${row.osvId}`, row]));
    let newActNow = 0;
    for (const f of findings) {
      const key = `${f.purl} ${f.osvId}`;
      const row = byKey.get(key);
      byKey.delete(key);
      if (f.bucket === "act-now" && row?.bucket !== "act-now") newActNow++;
      if (!row) await ctx.db.insert("findings", { projectId, ...f, firstSeen: now });
      else if (row.rule !== f.rule || row.bucket !== f.bucket || row.reason !== f.reason) await ctx.db.patch("findings", row._id, f);
    }
    for (const row of byKey.values()) await ctx.db.patch("findings", row._id, { resolvedAt: now });
    await ctx.db.patch("projects", projectId, { lastScannedAt: now });
    return newActNow;
  },
});

export const saveDigests = internalMutation({
  args: {
    now: v.number(),
    digests: v.array(v.object({
      userId: v.id("users"),
      outcome: digestOutcomeV,
    })),
  },
  handler: async (ctx, { now, digests }) => {
    for (const digest of digests) await ctx.db.insert("digests", { ...digest, createdAt: now });
  },
});
