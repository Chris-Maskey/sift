// @vitest-environment edge-runtime
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import npmLock from "../src/core/fixtures/package-lock.v3.json?raw";
import { type Recording, replayFetch } from "../src/core/fixtures/replay.ts";
import { api, internal } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");
const clerk = "https://api.clerk.com/v1";
const gh = "https://api.github.com";

// Shaped like Clerk's and GitHub's API docs, with fake IDs and tokens.
const base: Recording = [
  { method: "GET", url: `${clerk}/users/user_test`, status: 200, json: { id: "user_test", primary_email_address_id: "e1", email_addresses: [{ id: "e1", email_address: "dev@example.com", verification: { status: "verified" } }] } },
  { method: "GET", url: `${clerk}/users/user_test/oauth_access_tokens/oauth_github`, status: 200, json: [{ provider: "oauth_github", token: "ghu_fake" }] },
  { method: "GET", url: `${gh}/user/installations?per_page=100&page=1`, status: 200, json: { total_count: 1, installations: [{ id: 7 }] } },
  { method: "POST", url: `${gh}/app/installations/7/access_tokens`, status: 201, json: { token: "ghs_fake" } },
  { method: "GET", url: `${gh}/installation/repositories?per_page=100&page=1`, status: 200, json: { total_count: 1, repositories: [{ full_name: "octo/api", default_branch: "main" }] } },
];
const tree = (entries: object[]) => ({ method: "GET", url: `${gh}/repos/octo/api/git/trees/main?recursive=1`, status: 200, json: { sha: "t", truncated: false, tree: entries } });
const lockfileEntry = { path: "package-lock.json", type: "blob", sha: "blob1", size: npmLock.length };
const base64 = (text: string) => {
  let binary = "";
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
};
const blob = { method: "GET", url: `${gh}/repos/octo/api/git/blobs/blob1`, status: 200, json: { encoding: "base64", content: base64(npmLock) } };
const serve = (recording: Recording) => vi.stubGlobal("fetch", replayFetch(recording));

beforeEach(async () => {
  const { privateKey } = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const der = new Uint8Array(await crypto.subtle.exportKey("pkcs8", privateKey));
  vi.stubEnv("GITHUB_APP_PRIVATE_KEY", `-----BEGIN PRIVATE KEY-----\n${btoa(String.fromCharCode(...der))}\n-----END PRIVATE KEY-----\n`);
  vi.stubEnv("GITHUB_APP_ID", "123");
  vi.stubEnv("CLERK_SECRET_KEY", "sk_test_fake");
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const projects = (t: ReturnType<typeof convexTest>) => t.run((ctx) => ctx.db.query("projects").collect());
const installations = (t: ReturnType<typeof convexTest>) => t.run((ctx) => ctx.db.query("installations").collect());

describe("connect and sync", () => {
  it("refuses an installation GitHub does not list for this user", async () => {
    serve(base);
    const t = convexTest(schema, modules);
    expect(await t.withIdentity({ subject: "user_test" }).action(api.github.connect, { installationId: 99 })).toBe("not_yours");
    expect(await installations(t)).toHaveLength(0);
  });

  it("stores the installation, reads its lockfiles, then drops ones that are gone", async () => {
    serve([...base, tree([lockfileEntry, { path: "node_modules/x/package-lock.json", type: "blob", sha: "skip", size: 10 }]), blob]);
    const t = convexTest(schema, modules);
    const asUser = t.withIdentity({ subject: "user_test" });
    expect(await asUser.action(api.github.connect, { installationId: 7 })).toBe("connected");
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const [project] = await projects(t);
    expect(project).toMatchObject({ repo: "octo/api", path: "package-lock.json", blobSha: "blob1", status: { kind: "ok", manager: "npm" } });
    const home = await asUser.query(api.app.home, {});
    expect(home).toMatchObject({ allClearEmails: true, installations: 1, reading: false, syncFailed: false, projects: [{ kind: "ok", name: "api", manager: "npm" }] });
    expect(home?.projects[0]?.kind === "ok" && home.projects[0].packages).toHaveLength(8);

    await asUser.mutation(api.users.setAllClearEmails, { value: false });
    expect((await asUser.query(api.app.home, {}))?.allClearEmails).toBe(false);
    expect(await t.query(api.app.home, {})).toBeNull();

    serve([...base, tree([])]);
    await t.action(internal.github.syncAll, {});
    expect(await projects(t)).toHaveLength(0);
    expect(await t.run((ctx) => ctx.db.query("packages").collect())).toHaveLength(0);
  });

  it("records a failed sync and clears it on the next good one", async () => {
    serve([...base, tree([lockfileEntry]), blob]);
    const t = convexTest(schema, modules);
    await t.withIdentity({ subject: "user_test" }).action(api.github.connect, { installationId: 7 });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    serve([...base, { ...tree([]), status: 500, json: { message: "boom" } }]);
    await t.action(internal.github.syncAll, {});
    expect((await installations(t))[0]?.syncFailedAt).toBeTypeOf("number");
    expect(await projects(t)).toHaveLength(1);

    serve([...base, tree([lockfileEntry]), blob]);
    await t.action(internal.github.syncAll, {});
    expect((await installations(t))[0]?.syncFailedAt ?? null).toBeNull();
  });

  it("removes an installation that was uninstalled on GitHub", async () => {
    serve([...base, tree([lockfileEntry]), blob]);
    const t = convexTest(schema, modules);
    await t.withIdentity({ subject: "user_test" }).action(api.github.connect, { installationId: 7 });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    serve(base.map((r) => (r.url.endsWith("/access_tokens") ? { ...r, status: 404, json: { message: "Not Found" } } : r)));
    await t.action(internal.github.syncAll, {});
    expect(await installations(t)).toHaveLength(0);
    expect(await projects(t)).toHaveLength(0);
  });
});
