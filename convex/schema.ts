import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  /** CVE IDs in the CISA KEV catalog. */
  kev: defineTable({ cveId: v.string() }).index("by_cve", ["cveId"]),
  /** When each external feed was last refreshed. The 72-hour rule reads `refreshedAt`. */
  feeds: defineTable({ name: v.literal("kev"), released: v.string(), refreshedAt: v.number() }).index("by_name", ["name"]),
});
