import { v } from "convex/values";
import { internal } from "./_generated/api";
import { type ActionCtx, action, env, internalMutation, mutation } from "./_generated/server";

/** GET from Clerk's Backend API with the secret key. Server only. */
export async function clerkApi(path: string): Promise<unknown> {
  const response = await fetch(`https://api.clerk.com/v1${path}`, { headers: { authorization: `Bearer ${env.CLERK_SECRET_KEY}` } });
  if (!response.ok) throw new Error(`Clerk returned ${response.status} for ${path.split("/")[1]}`);
  return response.json();
}

/** The verified primary email in a Clerk Backend API user (GET /v1/users/{id}). Accepts unknown fields. */
export function primaryEmail(body: unknown): string | undefined {
  if (typeof body !== "object" || body === null || !("primary_email_address_id" in body) || !("email_addresses" in body)) return undefined;
  const { primary_email_address_id: primaryId, email_addresses: addresses } = body;
  if (!Array.isArray(addresses)) return undefined;
  for (const address of addresses) {
    if (typeof address !== "object" || address === null) continue;
    const { id, email_address: email, verification } = address;
    const verified = typeof verification === "object" && verification !== null && verification.status === "verified";
    if (id === primaryId && typeof email === "string" && verified) return email;
  }
  return undefined;
}

/**
 * Creates or updates the signed-in user's row. The email comes from Clerk's Backend API, not the session token,
 * so it is always the current verified primary email.
 */
export const store = action({
  args: {},
  handler: async (ctx): Promise<void> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not signed in");
    await saveUser(ctx, identity.subject);
  },
});

export async function saveUser(ctx: ActionCtx, clerkId: string): Promise<void> {
  const email = primaryEmail(await clerkApi(`/users/${encodeURIComponent(clerkId)}`));
  if (!email) throw new Error("The Clerk user has no verified primary email");
  await ctx.runMutation(internal.users.upsert, { clerkId, email, unsubscribeToken: crypto.randomUUID() });
}

/** The email setting starts on (docs/ui.md). The unsubscribe token is set once and never changes. */
export const upsert = internalMutation({
  args: { clerkId: v.string(), email: v.string(), unsubscribeToken: v.string() },
  handler: async (ctx, { clerkId, email, unsubscribeToken }) => {
    const user = await ctx.db.query("users").withIndex("by_clerk", (q) => q.eq("clerkId", clerkId)).unique();
    if (!user) return void (await ctx.db.insert("users", { clerkId, email, allClearEmails: true, unsubscribeToken }));
    if (user.email !== email) await ctx.db.patch("users", user._id, { email });
  },
});

/** The "Email me when all is clear" switch on /app. */
export const setAllClearEmails = mutation({
  args: { value: v.boolean() },
  handler: async (ctx, { value }) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not signed in");
    const user = await ctx.db.query("users").withIndex("by_clerk", (q) => q.eq("clerkId", identity.subject)).unique();
    if (!user) throw new Error("No user row for this Clerk user");
    await ctx.db.patch("users", user._id, { allClearEmails: value });
  },
});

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
