// @vitest-environment edge-runtime
import { convexTest } from "convex-test";
import { afterEach, describe, expect, it, vi } from "vitest";
import lockfile from "../src/core/fixtures/package-lock.v3.json?raw";
import recording from "../src/core/fixtures/http/npm.json";
import { type Recording, replayFetch } from "../src/core/fixtures/replay.ts";
import { parseKev } from "../src/core/sources.ts";
import { internal } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");
const NOW = new Date("2026-12-16T12:00:00Z").getTime();
const http: Recording = recording.http.map(({ method, url, status, json, ...rest }) => ({ method, url, status, json, ...("body" in rest && typeof rest.body === "string" ? { body: rest.body } : {}) }));

async function setup({ kevAgeMs = 0 } = {}) {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.stubGlobal("fetch", replayFetch(http));
  const t = convexTest(schema, modules);
  const installationId = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "user_1", email: "dev@example.com", allClearEmails: true });
    for (const cveId of parseKev(recording.kev).cves) await ctx.db.insert("kev", { cveId });
    await ctx.db.insert("feeds", { name: "kev", released: "2026-12-15T00:00:00Z", refreshedAt: NOW - kevAgeMs });
    return ctx.db.insert("installations", { userId, installationId: 1 });
  });
  const project = { installationId, repo: "me/api", path: "package-lock.json" };
  await t.action(internal.projects.ingest, { ...project, blobSha: "sha-1", text: lockfile });
  return { t, project };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("weekly scan over a stored package list", () => {
  it("stores packages with parents, never the lockfile, and skips an unchanged blob", async () => {
    const { t, project } = await setup();
    const rows = await t.run((ctx) => ctx.db.query("packages").collect());
    expect(rows).toHaveLength(8);
    expect(rows.find((p) => p.name === "follow-redirects")?.parents).toEqual([{ name: "axios", range: "^1.10.0" }]);
    expect(JSON.stringify(await t.run((ctx) => ctx.db.query("projects").collect()))).not.toContain("lockfileVersion");

    // Same SHA: no parse, so even garbage text changes nothing.
    await t.action(internal.projects.ingest, { ...project, blobSha: "sha-1", text: "not a lockfile" });
    expect(await t.run((ctx) => ctx.db.query("packages").collect())).toHaveLength(8);
  });

  it("writes findings and one digest with counts per rule", async () => {
    const { t } = await setup();
    await t.action(internal.scan.run, { kind: "weekly" });
    const findings = await t.run((ctx) => ctx.db.query("findings").collect());
    expect(findings.filter((f) => f.bucket === "fix-week").map((f) => f.purl).sort()).toEqual(["pkg:npm/axios@0.21.1", "pkg:npm/lodash@4.17.20"]);
    const [digest, ...more] = await t.run((ctx) => ctx.db.query("digests").collect());
    expect(more).toHaveLength(0);
    expect(digest?.outcome).toEqual({ kind: "verdict", projects: 1, counts: [0, 0, 5, 2, 26] });
  });

  it("resolves findings that disappear on the next scan", async () => {
    const { t, project } = await setup();
    await t.action(internal.scan.run, { kind: "daily" });
    // The project moves to a lockfile with no packages left.
    await t.mutation(internal.projects.store, { ...project, blobSha: "sha-2", result: { kind: "ok", manager: "npm", packages: [] } });
    await t.action(internal.scan.run, { kind: "daily" });
    const findings = await t.run((ctx) => ctx.db.query("findings").collect());
    expect(findings.length).toBeGreaterThan(0);
    expect(findings.every((f) => f.resolvedAt === NOW)).toBe(true);
    expect(await t.run((ctx) => ctx.db.query("digests").collect())).toHaveLength(0);
  });

  it("gives no verdict when KEV is older than 72 hours", async () => {
    const { t } = await setup({ kevAgeMs: 73 * 60 * 60 * 1000 });
    await t.action(internal.scan.run, { kind: "weekly" });
    const [digest] = await t.run((ctx) => ctx.db.query("digests").collect());
    expect(digest?.outcome).toEqual({ kind: "no_verdict", failed: "kev" });
    expect(await t.run((ctx) => ctx.db.query("findings").collect())).toHaveLength(0);
  });
});
