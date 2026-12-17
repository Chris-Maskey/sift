import { projectNames } from "../src/core/github.ts";
import { query } from "./_generated/server";
import { projectPackages, userProjects } from "./scan";

/**
 * Everything /connect and /app show for the signed-in user. /app checks the package lists in the browser
 * with the same core as the weekly scan, so this returns packages, not a stored verdict.
 */
export const home = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    const user = await ctx.db.query("users").withIndex("by_clerk", (q) => q.eq("clerkId", identity.subject)).unique();
    if (!user) return null;
    const installations = await ctx.db.query("installations").withIndex("by_user", (q) => q.eq("userId", user._id)).collect();
    const list = await userProjects(ctx, user._id);
    const names = projectNames(list);
    const projects = [];
    // shortcut: every package of every project in one query; past ~30,000 packages, page it or store the verdict.
    for (const [i, p] of list.entries()) {
      const name = names[i] ?? p.repo;
      projects.push(
        p.status.kind === "ok"
          ? { kind: "ok" as const, name, lockfile: p.path, blobSha: p.blobSha, manager: p.status.manager, packages: await projectPackages(ctx, p._id) }
          : { kind: "not_scanned" as const, name, reason: p.status.reason },
      );
    }
    return {
      allClearEmails: user.allClearEmails,
      installations: installations.length,
      reading: installations.some((i) => i.syncedAt === undefined && i.syncFailedAt === undefined),
      syncFailed: installations.some((i) => i.syncFailedAt !== undefined),
      projects,
    };
  },
});
