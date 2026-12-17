import { type ObjectType, v } from "convex/values";
import { parseLockfile } from "../src/core/lockfile.ts";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { type ActionCtx, type MutationCtx, internalAction, internalMutation, internalQuery } from "./_generated/server";
import { managerV, packageV } from "./schema";

/** Convex arrays hold at most 8,192 items; a bigger lockfile is reported, not cut short. */
const MAX_PACKAGES = 8000;

const ingestArgs = { installationId: v.id("installations"), repo: v.string(), path: v.string(), blobSha: v.string(), text: v.string() };

/**
 * Parse a lockfile and store its package list. The text is never stored.
 * Skips the parse when the blob SHA has not changed (README, Scaling). A file we could not scan is parsed
 * again, so a parser fix reaches it without a new commit.
 */
export async function ingestLockfile(ctx: ActionCtx, { text, ...project }: ObjectType<typeof ingestArgs>): Promise<void> {
  const current = await ctx.runQuery(internal.projects.find, { installationId: project.installationId, repo: project.repo, path: project.path });
  if (current?.blobSha === project.blobSha && current.status.kind === "ok") return;

  const parsed = parseLockfile({ text, filename: project.path.split("/").at(-1) ?? project.path });
  if (parsed.kind === "ok" && parsed.packages.length > MAX_PACKAGES) {
    await ctx.runMutation(internal.projects.store, { ...project, result: { kind: "not_scanned", reason: `Too many packages (${parsed.packages.length}). The limit is ${MAX_PACKAGES}.` } });
  } else if (parsed.kind === "ok") {
    await ctx.runMutation(internal.projects.store, { ...project, result: { kind: "ok", manager: parsed.manager, packages: parsed.packages } });
  } else {
    const reason = parsed.kind === "unsupported" ? parsed.reason : "Not a package-lock.json, pnpm-lock.yaml or uv.lock file.";
    await ctx.runMutation(internal.projects.store, { ...project, result: { kind: "not_scanned", reason } });
  }
}

export const ingest = internalAction({ args: ingestArgs, handler: ingestLockfile });

const projectKey = { installationId: v.id("installations"), repo: v.string(), path: v.string() };

export const find = internalQuery({
  args: projectKey,
  handler: (ctx, { installationId, repo, path }) =>
    ctx.db.query("projects").withIndex("by_installation_repo_path", (q) => q.eq("installationId", installationId).eq("repo", repo).eq("path", path)).unique(),
});

/** Replace a project's package list in one transaction, so a scan never sees half of it. */
export const store = internalMutation({
  args: {
    ...projectKey,
    blobSha: v.string(),
    result: v.union(
      v.object({ kind: v.literal("ok"), manager: managerV, packages: v.array(packageV) }),
      v.object({ kind: v.literal("not_scanned"), reason: v.string() }),
    ),
  },
  handler: async (ctx, { result, ...project }) => {
    const status = result.kind === "ok" ? { kind: result.kind, manager: result.manager } : result;
    const existing = await ctx.db.query("projects").withIndex("by_installation_repo_path", (q) => q.eq("installationId", project.installationId).eq("repo", project.repo).eq("path", project.path)).unique();
    const projectId = existing?._id ?? (await ctx.db.insert("projects", { ...project, status }));
    if (existing) await ctx.db.patch("projects", existing._id, { blobSha: project.blobSha, status });

    for (const row of await ctx.db.query("packages").withIndex("by_project", (q) => q.eq("projectId", projectId)).collect()) {
      await ctx.db.delete("packages", row._id);
    }
    for (const pkg of result.kind === "ok" ? result.packages : []) await ctx.db.insert("packages", { projectId, ...pkg });
    return projectId;
  },
});

/** Delete this installation's projects that are no longer in GitHub, with their packages and findings. */
export async function deleteProjects(ctx: MutationCtx, { installationId, keep }: { installationId: Id<"installations">; keep: { repo: string; path: string }[] }) {
  const kept = new Set(keep.map(({ repo, path }) => `${repo}\n${path}`));
  for (const project of await ctx.db.query("projects").withIndex("by_installation_repo_path", (q) => q.eq("installationId", installationId)).collect()) {
    if (kept.has(`${project.repo}\n${project.path}`)) continue;
    for (const row of await ctx.db.query("packages").withIndex("by_project", (q) => q.eq("projectId", project._id)).collect()) await ctx.db.delete("packages", row._id);
    for (const row of await ctx.db.query("findings").withIndex("by_project", (q) => q.eq("projectId", project._id)).collect()) await ctx.db.delete("findings", row._id);
    await ctx.db.delete("projects", project._id);
  }
}

export const prune = internalMutation({
  args: { installationId: v.id("installations"), keep: v.array(v.object({ repo: v.string(), path: v.string() })) },
  handler: deleteProjects,
});
