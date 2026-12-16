import { v } from "convex/values";
import { KEV_LOOKUP_MAX, KEV_URL, parseKev } from "../src/core/sources.ts";
import { internal } from "./_generated/api";
import { internalAction, internalMutation, query } from "./_generated/server";

/** Download the KEV catalog and store its CVE IDs. Runs from crons.ts. */
export const refresh = internalAction({
  args: {},
  handler: async (ctx) => {
    const response = await fetch(KEV_URL);
    if (!response.ok) throw new Error(`KEV download failed: HTTP ${response.status}`);
    const kev = parseKev(await response.json());
    await ctx.runMutation(internal.kev.store, { cves: [...kev.cves], released: kev.released });
  },
});

export const store = internalMutation({
  args: { cves: v.array(v.string()), released: v.string() },
  handler: async (ctx, { cves, released }) => {
    const wanted = new Set(cves);
    const existing = await ctx.db.query("kev").collect();
    const have = new Set(existing.map((row) => row.cveId));
    for (const row of existing) if (!wanted.has(row.cveId)) await ctx.db.delete("kev", row._id);
    for (const cveId of wanted) if (!have.has(cveId)) await ctx.db.insert("kev", { cveId });

    const feed = await ctx.db.query("feeds").withIndex("by_name", (q) => q.eq("name", "kev")).unique();
    const update = { name: "kev" as const, released, refreshedAt: Date.now() };
    if (feed) await ctx.db.replace("feeds", feed._id, update);
    else await ctx.db.insert("feeds", update);
  },
});

const CVE = /^CVE-\d{4}-\d{4,}$/;

/**
 * Public: which of these CVE IDs are in KEV, and when the data was refreshed.
 * The paste box sends only CVE IDs, never package names. Returns null before the first refresh.
 */
export const lookup = query({
  args: { cves: v.array(v.string()) },
  handler: async (ctx, { cves }) => {
    if (cves.length > KEV_LOOKUP_MAX) throw new Error(`At most ${KEV_LOOKUP_MAX} CVE IDs per lookup`);
    if (!cves.every((cve) => CVE.test(cve))) throw new Error("Invalid CVE ID");
    const feed = await ctx.db.query("feeds").withIndex("by_name", (q) => q.eq("name", "kev")).unique();
    if (!feed) return null;
    const known: string[] = [];
    for (const cveId of new Set(cves)) {
      const row = await ctx.db.query("kev").withIndex("by_cve", (q) => q.eq("cveId", cveId)).unique();
      if (row) known.push(cveId);
    }
    return { known, released: feed.released, refreshedAt: feed.refreshedAt };
  },
});
