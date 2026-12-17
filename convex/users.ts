import { v } from "convex/values";
import { internalMutation } from "./_generated/server";

/** Stop all email for the user with this unsubscribe token. Returns false for an unknown token. */
export const unsubscribe = internalMutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const user = await ctx.db.query("users").withIndex("by_unsubscribe_token", (q) => q.eq("unsubscribeToken", token)).unique();
    if (!user) return false;
    if (user.unsubscribedAt === undefined) await ctx.db.patch("users", user._id, { unsubscribedAt: Date.now() });
    return true;
  },
});
