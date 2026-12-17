import { vEmailId } from "@convex-dev/resend";
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const managerV = v.union(v.literal("npm"), v.literal("pnpm"), v.literal("uv"));

/** One package from a parsed lockfile: never the lockfile itself (README, Privacy and trust). */
export const packageV = v.object({
  ecosystem: v.union(v.literal("npm"), v.literal("PyPI")),
  name: v.string(),
  version: v.string(),
  purl: v.string(),
  scope: v.union(v.literal("prod"), v.literal("dev")),
  direct: v.boolean(),
  parents: v.array(v.object({ name: v.string(), range: v.optional(v.string()) })),
});

export const bucketV = v.union(v.literal("act-now"), v.literal("fix-week"), v.literal("watching"), v.literal("fine"));
/** `counts[i]` is how many findings rule i + 1 matched. `failed` names the source that failed: osv, kev, epss or internal. */
export const digestOutcomeV = v.union(
  v.object({ kind: v.literal("verdict"), projects: v.number(), counts: v.array(v.number()) }),
  v.object({ kind: v.literal("no_verdict"), failed: v.string() }),
);
export const ruleV = v.union(v.literal(1), v.literal(2), v.literal(3), v.literal(4), v.literal(5));

export default defineSchema({
  /** `unsubscribeToken` goes in every email's unsubscribe link. `unsubscribedAt` set means: send nothing. */
  users: defineTable({ clerkId: v.string(), email: v.string(), allClearEmails: v.boolean(), unsubscribeToken: v.string(), unsubscribedAt: v.optional(v.number()) })
    .index("by_clerk", ["clerkId"])
    .index("by_unsubscribe_token", ["unsubscribeToken"]),
  /** syncedAt: the last good lockfile sync from GitHub. syncFailedAt: set when the last sync failed, cleared when one works. */
  installations: defineTable({ userId: v.id("users"), installationId: v.number(), syncedAt: v.optional(v.number()), syncFailedAt: v.optional(v.number()) }).index("by_installation", ["installationId"]).index("by_user", ["userId"]),
  /** One lockfile path in one repo. */
  projects: defineTable({
    installationId: v.id("installations"),
    repo: v.string(),
    path: v.string(),
    blobSha: v.string(),
    status: v.union(v.object({ kind: v.literal("ok"), manager: managerV }), v.object({ kind: v.literal("not_scanned"), reason: v.string() })),
    lastScannedAt: v.optional(v.number()),
  })
    .index("by_installation_repo_path", ["installationId", "repo", "path"]),
  packages: defineTable({ projectId: v.id("projects"), ...packageV.fields }).index("by_project", ["projectId"]),
  /** One row per package and OSV ID. `resolvedAt` is set when a scan no longer finds it. */
  findings: defineTable({
    projectId: v.id("projects"),
    purl: v.string(),
    name: v.string(),
    version: v.string(),
    osvId: v.string(),
    rule: ruleV,
    bucket: bucketV,
    reason: v.string(),
    firstSeen: v.number(),
    resolvedAt: v.optional(v.number()),
  }).index("by_project", ["projectId", "resolvedAt"]),
  /** One row per user per weekly digest, with the Resend email ID when one was sent. */
  digests: defineTable({
    userId: v.id("users"),
    createdAt: v.number(),
    outcome: digestOutcomeV,
    emailId: v.optional(vEmailId),
  }).index("by_user", ["userId"]),
  /** CVE IDs in the CISA KEV catalog. */
  kev: defineTable({ cveId: v.string() }).index("by_cve", ["cveId"]),
  /** When each external feed was last refreshed. The 72-hour rule reads `refreshedAt`. */
  feeds: defineTable({ name: v.literal("kev"), released: v.string(), refreshedAt: v.number() }).index("by_name", ["name"]),
});
