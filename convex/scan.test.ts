// @vitest-environment edge-runtime
import { Resend, type SendEmailOptions } from "@convex-dev/resend";
import resendTest from "@convex-dev/resend/test";
import { convexTest } from "convex-test";
import { afterEach, describe, expect, it, vi } from "vitest";
import npmLock from "../src/core/fixtures/package-lock.v3.json?raw";
import npmRecording from "../src/core/fixtures/http/npm.json";
import { type Recording, replayFetch } from "../src/core/fixtures/replay.ts";
import uvRecording from "../src/core/fixtures/http/uv.json";
import uvLock from "../src/core/fixtures/uv.lock?raw";
import { parseKev } from "../src/core/sources.ts";
import { internal } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");
const NOW = new Date("2026-12-16T12:00:00Z").getTime();
const HOUR = 60 * 60 * 1000;
const toRecording = (r: typeof npmRecording | typeof uvRecording): Recording =>
  r.http.map(({ method, url, status, json, ...rest }) => ({ method, url, status, json, ...("body" in rest && typeof rest.body === "string" ? { body: rest.body } : {}) }));
const http = [...toRecording(npmRecording), ...toRecording(uvRecording)];

/** Every email the scan sends; each call still goes through the real Resend component. */
function sent() {
  const spy = vi.spyOn(Resend.prototype, "sendEmail");
  return () => spy.mock.calls.flatMap(([, options]): SendEmailOptions[] => (typeof options === "object" ? [options] : []));
}

async function setup({ kevAgeMs = 0, lockfile = { text: npmLock, path: "package-lock.json" }, allClearEmails = true, extraKev = [] as string[] } = {}) {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.stubGlobal("fetch", replayFetch(http));
  vi.stubEnv("APP_URL", "https://app.example");
  vi.stubEnv("CONVEX_SITE_URL", "https://site.example");
  vi.stubEnv("RESEND_API_KEY", "re_test");
  const t = convexTest(schema, modules);
  resendTest.register(t);
  const installationId = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "user_1", email: "delivered@resend.dev", allClearEmails, unsubscribeToken: "tok-1" });
    for (const cveId of [...parseKev(npmRecording.kev).cves, ...extraKev]) await ctx.db.insert("kev", { cveId });
    await ctx.db.insert("feeds", { name: "kev", released: "2026-12-15T00:00:00Z", refreshedAt: NOW - kevAgeMs });
    return ctx.db.insert("installations", { userId, installationId: 1 });
  });
  const project = { installationId, repo: "me/api", path: lockfile.path };
  await t.action(internal.projects.ingest, { ...project, blobSha: "sha-1", text: lockfile.text });
  return { t, project, emails: sent() };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("scan over a stored package list", () => {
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

  it("weekly: writes findings and a digest, and emails the verdict with one-click unsubscribe", async () => {
    const { t, emails } = await setup();
    await t.action(internal.scan.run, { kind: "weekly" });
    const findings = await t.run((ctx) => ctx.db.query("findings").collect());
    expect(findings.filter((f) => f.bucket === "fix-week").map((f) => f.purl).sort()).toEqual(["pkg:npm/axios@0.21.1", "pkg:npm/lodash@4.17.20"]);
    const [digest, ...more] = await t.run((ctx) => ctx.db.query("digests").collect());
    expect(more).toHaveLength(0);
    expect(digest?.outcome).toEqual({ kind: "verdict", projects: 1, counts: [0, 0, 5, 2, 26] });
    expect(digest?.emailId).toBeDefined();

    const [email, ...others] = emails();
    expect(others).toHaveLength(0);
    expect(email).toMatchObject({ to: "delivered@resend.dev", subject: "Quiet Deps: 2 things to fix in api." });
    expect(email?.text).toContain("npm install lodash@4.17.21");
    expect(email?.headers).toEqual([
      { name: "List-Unsubscribe", value: "<https://site.example/unsubscribe?token=tok-1>" },
      { name: "List-Unsubscribe-Post", value: "List-Unsubscribe=One-Click" },
    ]);
  });

  it("daily: resolves findings that disappear, and sends nothing without new Act now items", async () => {
    const { t, project, emails } = await setup();
    await t.action(internal.scan.run, { kind: "daily" });
    // The project moves to a lockfile with no packages left.
    await t.mutation(internal.projects.store, { ...project, blobSha: "sha-2", result: { kind: "ok", manager: "npm", packages: [] } });
    await t.action(internal.scan.run, { kind: "daily" });
    const findings = await t.run((ctx) => ctx.db.query("findings").collect());
    expect(findings.length).toBeGreaterThan(0);
    expect(findings.every((f) => f.resolvedAt === NOW)).toBe(true);
    expect(await t.run((ctx) => ctx.db.query("digests").collect())).toHaveLength(0);
    expect(emails()).toHaveLength(0);
  });

  it("daily: alerts once when a prod finding becomes known exploited", async () => {
    // lodash's GHSA-35jh-r3h4-6jhm is CVE-2021-23337; putting it in KEV makes it rule 2.
    const { t, emails } = await setup({ extraKev: ["CVE-2021-23337"] });
    await t.action(internal.scan.run, { kind: "daily" });
    await t.action(internal.scan.run, { kind: "daily" });
    expect(emails().map((e) => e.subject)).toEqual(["Quiet Deps: Act now: known exploited vulnerability in api."]);
  });

  it("weekly with KEV older than 72 hours: no verdict, then the daily run retries", async () => {
    const { t, emails } = await setup({ kevAgeMs: 73 * HOUR });
    await t.action(internal.scan.run, { kind: "weekly" });
    expect((await t.run((ctx) => ctx.db.query("digests").collect())).map((d) => d.outcome)).toEqual([{ kind: "no_verdict", failed: "kev" }]);
    expect(await t.run((ctx) => ctx.db.query("findings").collect())).toHaveLength(0);

    // A daily run with stale data sends nothing.
    await t.action(internal.scan.run, { kind: "daily" });
    await t.run(async (ctx) => {
      const feed = await ctx.db.query("feeds").first();
      if (feed) await ctx.db.patch("feeds", feed._id, { refreshedAt: NOW });
    });
    await t.action(internal.scan.run, { kind: "daily" });
    expect(emails().map((e) => e.subject)).toEqual(["Quiet Deps: No verdict this week.", "Quiet Deps: 2 things to fix in api."]);
  });

  it("weekly after a failed GitHub sync: no verdict, never last week's package list", async () => {
    const { t, project } = await setup();
    await t.run((ctx) => ctx.db.patch("installations", project.installationId, { syncFailedAt: NOW }));
    await t.action(internal.scan.run, { kind: "weekly" });
    expect((await t.run((ctx) => ctx.db.query("digests").collect())).map((d) => d.outcome)).toEqual([{ kind: "no_verdict", failed: "github" }]);
  });

  it("all clear: emails only when the user wants all-clear emails", async () => {
    const off = await setup({ lockfile: { text: uvLock, path: "uv.lock" }, allClearEmails: false });
    await off.t.action(internal.scan.run, { kind: "weekly" });
    expect(off.emails()).toHaveLength(0);
    expect((await off.t.run((ctx) => ctx.db.query("digests").collect()))[0]?.outcome.kind).toBe("verdict");
    vi.restoreAllMocks();

    const on = await setup({ lockfile: { text: uvLock, path: "uv.lock" } });
    await on.t.action(internal.scan.run, { kind: "weekly" });
    expect(on.emails().map((e) => e.subject)).toEqual(["Quiet Deps: Your project is fine this week."]);
  });

  it("unsubscribe: GET only asks, POST stops all email", async () => {
    const { t, emails } = await setup();
    expect((await t.fetch("/unsubscribe?token=tok-1")).status).toBe(200);
    expect(await t.run(async (ctx) => (await ctx.db.query("users").first())?.unsubscribedAt ?? 0)).toBe(0);
    expect((await t.fetch("/unsubscribe?token=nope", { method: "POST" })).status).toBe(404);
    expect((await t.fetch("/unsubscribe?token=tok-1", { method: "POST" })).status).toBe(200);
    await t.action(internal.scan.run, { kind: "weekly" });
    expect(emails()).toHaveLength(0);
  });
});

