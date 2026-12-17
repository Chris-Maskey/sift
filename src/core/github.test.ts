import { createVerify, generateKeyPairSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type Recording, replayFetch } from "./fixtures/replay.ts";
import { appJwt, installationToken, listLockfiles, listRepos, projectNames, readBlob, userInstallationIds } from "./github.ts";
import { isRecord } from "./graph.ts";

// Recorded with `gh api` from the public repo antfu-collective/ni at commit d27dccd on 2026-12-16.
const json: unknown = JSON.parse(readFileSync(new URL("./fixtures/http/github.json", import.meta.url), "utf8"));
const http: Recording = isRecord(json) && Array.isArray(json.http)
  ? json.http.filter(isRecord).map((r) => ({ method: String(r.method), url: String(r.url), status: Number(r.status), json: r.json }))
  : [];
const github = { fetch: replayFetch(http), token: "test", repo: "antfu-collective/ni" };

describe("GitHub lockfile fetch on a recorded tree", () => {
  it("finds lockfiles at every depth and skips empty files", async () => {
    const { lockfiles, truncated } = await listLockfiles({ ...github, ref: "d27dccd94e04acd1bef06e679f50cdca78c6a6eb" });
    expect(truncated).toBe(false);
    expect(lockfiles).toEqual([
      { path: "pnpm-lock.yaml", sha: "8a69fa5780c08c12a4e6dbd1d2b5650d6945e2e2" },
      { path: "test/fixtures/catalog/pnpm-default-only/pnpm-lock.yaml", sha: "b0a073a9c139532d0cc2b381cad8a03e56276dea" },
      { path: "test/fixtures/catalog/pnpm/pnpm-lock.yaml", sha: "b0a073a9c139532d0cc2b381cad8a03e56276dea" },
    ]);
  });

  it("decodes a blob to text", async () => {
    expect(await readBlob({ ...github, sha: "b0a073a9c139532d0cc2b381cad8a03e56276dea" })).toBe("lockfileVersion: '9.0'\n");
  });

  it("names GitHub as the failed source", async () => {
    await expect(readBlob({ ...github, fetch: async () => new Response("", { status: 404 }), sha: "x" })).rejects.toMatchObject({ source: "github" });
  });
});

describe("GitHub App auth", () => {
  it("signs an RS256 JWT with the PKCS#1 key GitHub issues", async () => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      privateKeyEncoding: { type: "pkcs1", format: "pem" },
      publicKeyEncoding: { type: "spki", format: "pem" },
    });
    const jwt = await appJwt({ appId: "123", privateKey, now: Date.UTC(2026, 11, 16, 12) });
    const [header = "", payload = "", signature = ""] = jwt.split(".");
    expect(createVerify("RSA-SHA256").update(`${header}.${payload}`).verify(publicKey, Buffer.from(signature, "base64url"))).toBe(true);
    const iat = Date.UTC(2026, 11, 16, 12) / 1000 - 60;
    expect(JSON.parse(Buffer.from(payload, "base64url").toString())).toEqual({ iat, exp: iat + 600, iss: "123" });
    expect(JSON.parse(Buffer.from(header, "base64url").toString())).toEqual({ alg: "RS256", typ: "JWT" });
  });
});

// Shaped like GitHub's REST docs (2022-11-28), with fake IDs: these endpoints need real App credentials to record.
const api = "https://api.github.com";
const repo = (n: number) => ({ id: n, full_name: `octo/repo-${n}`, default_branch: n === 1 ? "trunk" : "main", private: true });

describe("GitHub installation calls", () => {
  it("gets an installation token", async () => {
    const fetch = replayFetch([{ method: "POST", url: `${api}/app/installations/7/access_tokens`, status: 201, json: { token: "ghs_fake", expires_at: "2026-12-16T13:00:00Z" } }]);
    expect(await installationToken({ fetch, jwt: "jwt", installationId: 7 })).toBe("ghs_fake");
  });

  it("pages through repos and user installations", async () => {
    const fetch = replayFetch([
      { method: "GET", url: `${api}/installation/repositories?per_page=100&page=1`, status: 200, json: { total_count: 101, repositories: Array.from({ length: 100 }, (_, i) => repo(i + 1)) } },
      { method: "GET", url: `${api}/installation/repositories?per_page=100&page=2`, status: 200, json: { total_count: 101, repositories: [repo(101)] } },
      { method: "GET", url: `${api}/user/installations?per_page=100&page=1`, status: 200, json: { total_count: 2, installations: [{ id: 7, account: { login: "octo" } }, { id: 9 }] } },
    ]);
    const repos = await listRepos({ fetch, token: "t" });
    expect(repos).toHaveLength(101);
    expect(repos[0]).toEqual({ repo: "octo/repo-1", branch: "trunk" });
    expect(await userInstallationIds({ fetch, token: "t" })).toEqual([7, 9]);
  });

  it("retries a server error once", async () => {
    const tree = { sha: "t", truncated: false, tree: [{ path: "uv.lock", type: "blob", sha: "u1", size: 9 }] };
    const answers = [new Response("{}", { status: 500 }), Response.json(tree)];
    const fetch = async () => answers.shift() ?? new Response("{}", { status: 500 });
    expect(await listLockfiles({ fetch, token: "t", repo: "octo/big", ref: "main" })).toEqual({ lockfiles: [{ path: "uv.lock", sha: "u1" }], truncated: false });
  });

  it("treats an empty repo (409) as having no lockfiles", async () => {
    const fetch = replayFetch([{ method: "GET", url: `${api}/repos/octo/empty/git/trees/main?recursive=1`, status: 409, json: { message: "Git Repository is empty." } }]);
    expect(await listLockfiles({ fetch, token: "t", repo: "octo/empty", ref: "main" })).toEqual({ lockfiles: [], truncated: false });
  });
});

describe("projectNames", () => {
  it("adds the file name, then the owner, only where names collide", () => {
    expect(
      projectNames([
        { repo: "me/RAG", path: "uv.lock" },
        { repo: "me/RAG", path: "pnpm-lock.yaml" },
        { repo: "me/RAG", path: "apps/api/uv.lock" },
        { repo: "me/api", path: "package-lock.json" },
        { repo: "org/api", path: "package-lock.json" },
        { repo: "me/web", path: "package-lock.json" },
      ]),
    ).toEqual(["RAG (uv.lock)", "RAG (pnpm-lock.yaml)", "RAG/apps/api", "me/api", "org/api", "web"]);
  });
});

