import { v } from "convex/values";
import { appJwt, installationToken, listLockfiles, listRepos, readBlob, userInstallationIds } from "../src/core/github.ts";
import { isRecord } from "../src/core/graph.ts";
import { SourceError } from "../src/core/sources.ts";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { type ActionCtx, action, env, internalAction, internalMutation, internalQuery, query } from "./_generated/server";
import { deleteProjects, ingestLockfile } from "./projects";
import { projectName } from "./scan";
import { clerkApi, saveUser } from "./users";

/** The user's GitHub token, which Clerk keeps from the GitHub App sign-in. */
async function githubUserToken(clerkId: string): Promise<string> {
  const json = await clerkApi(`/users/${encodeURIComponent(clerkId)}/oauth_access_tokens/oauth_github`);
  const list: unknown = isRecord(json) ? json.data : json;
  const first = Array.isArray(list) ? list.find(isRecord) : undefined;
  if (typeof first?.token !== "string") throw new Error("Clerk has no GitHub token for this user");
  return first.token;
}

/**
 * GitHub sends the user back to /connect with an installation ID. Anyone can type one into the URL,
 * so store it only if GitHub lists it for this user (docs/ui.md, Routes).
 */
export const connect = action({
  args: { installationId: v.number() },
  handler: async (ctx, { installationId }): Promise<"connected" | "not_yours"> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not signed in");
    const ids = await userInstallationIds({ fetch, token: await githubUserToken(identity.subject) });
    if (!ids.includes(installationId)) return "not_yours";
    await saveUser(ctx, identity.subject);
    const id = await ctx.runMutation(internal.github.saveInstallation, { clerkId: identity.subject, installationId });
    await ctx.scheduler.runAfter(0, internal.github.sync, { installationId: id });
    return "connected";
  },
});

export const saveInstallation = internalMutation({
  args: { clerkId: v.string(), installationId: v.number() },
  handler: async (ctx, { clerkId, installationId }) => {
    const user = await ctx.db.query("users").withIndex("by_clerk", (q) => q.eq("clerkId", clerkId)).unique();
    if (!user) throw new Error("No user row for this Clerk user");
    const existing = await ctx.db.query("installations").withIndex("by_installation", (q) => q.eq("installationId", installationId)).unique();
    if (!existing) return ctx.db.insert("installations", { userId: user._id, installationId });
    if (existing.userId !== user._id) await ctx.db.patch("installations", existing._id, { userId: user._id });
    return existing._id;
  },
});

/**
 * Bring one installation's projects in line with GitHub: read lockfiles whose blob SHA changed,
 * and delete projects whose repo or lockfile is gone. An uninstalled App (404) removes the installation.
 */
async function syncInstallation(ctx: ActionCtx, installationId: Id<"installations">): Promise<void> {
  const installation = await ctx.runQuery(internal.github.installation, { installationId });
  if (!installation) return;
  const jwt = await appJwt({ appId: env.GITHUB_APP_ID, privateKey: env.GITHUB_APP_PRIVATE_KEY, now: Date.now() });
  let token: string;
  try {
    token = await installationToken({ fetch, jwt, installationId: installation.installationId });
  } catch (error) {
    if (error instanceof SourceError && error.status === 404) return void (await ctx.runMutation(internal.github.remove, { installationId }));
    throw error;
  }

  const keep: { repo: string; path: string }[] = [];
  let complete = true;
  for (const { repo, branch } of await listRepos({ fetch, token })) {
    const { lockfiles, truncated } = await listLockfiles({ fetch, token, repo, ref: branch });
    complete &&= !truncated;
    for (const { path, sha } of lockfiles) {
      keep.push({ repo, path });
      const current = await ctx.runQuery(internal.projects.find, { installationId, repo, path });
      if (current?.blobSha === sha) continue;
      await ingestLockfile(ctx, { installationId, repo, path, blobSha: sha, text: await readBlob({ fetch, token, repo, sha }) });
    }
  }
  // A truncated tree may hide lockfiles, so delete nothing on that run.
  if (complete) await ctx.runMutation(internal.projects.prune, { installationId, keep });
}

/** One installation, right after connect. A failure is recorded, so the next scan gives no verdict. */
async function syncAndRecord(ctx: ActionCtx, installationId: Id<"installations">): Promise<void> {
  try {
    await syncInstallation(ctx, installationId);
    await ctx.runMutation(internal.github.syncResult, { installationId });
  } catch (error) {
    console.error(JSON.stringify({ event: "github.sync_failed", installationId, message: String(error) }));
    await ctx.runMutation(internal.github.syncResult, { installationId, failedAt: Date.now() });
  }
}

export const sync = internalAction({ args: { installationId: v.id("installations") }, handler: (ctx, { installationId }) => syncAndRecord(ctx, installationId) });

/** Every installation, daily before the scans. */
export const syncAll = internalAction({
  args: {},
  handler: async (ctx) => {
    for (const { _id } of await ctx.runQuery(internal.github.installations, {})) {
      await syncAndRecord(ctx, _id);
    }
  },
});

export const installation = internalQuery({
  args: { installationId: v.id("installations") },
  handler: (ctx, { installationId }) => ctx.db.get("installations", installationId),
});

export const installations = internalQuery({ args: {}, handler: (ctx) => ctx.db.query("installations").collect() });

export const syncResult = internalMutation({
  args: { installationId: v.id("installations"), failedAt: v.optional(v.number()) },
  handler: async (ctx, { installationId, failedAt }) => {
    if (!(await ctx.db.get("installations", installationId))) return; // removed during the sync
    await ctx.db.patch("installations", installationId, failedAt === undefined ? { syncedAt: Date.now(), syncFailedAt: undefined } : { syncFailedAt: failedAt });
  },
});

export const remove = internalMutation({
  args: { installationId: v.id("installations") },
  handler: async (ctx, { installationId }) => {
    await deleteProjects(ctx, { installationId, keep: [] });
    await ctx.db.delete("installations", installationId);
  },
});

/** What /connect shows: the signed-in user's installations and the lockfiles found so far. */
export const status = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    const user = await ctx.db.query("users").withIndex("by_clerk", (q) => q.eq("clerkId", identity.subject)).unique();
    if (!user) return { installations: 0, reading: false, syncFailed: false, projects: [] };
    const installations = await ctx.db.query("installations").withIndex("by_user", (q) => q.eq("userId", user._id)).collect();
    const projects = [];
    for (const installation of installations) {
      for (const p of await ctx.db.query("projects").withIndex("by_installation_repo_path", (q) => q.eq("installationId", installation._id)).collect()) {
        projects.push({ name: projectName(p.repo, p.path), scanned: p.status.kind === "ok", reason: p.status.kind === "not_scanned" ? p.status.reason : undefined });
      }
    }
    return {
      installations: installations.length,
      reading: installations.some((i) => i.syncedAt === undefined && i.syncFailedAt === undefined),
      syncFailed: installations.some((i) => i.syncFailedAt !== undefined),
      projects,
    };
  },
});
