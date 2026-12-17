import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type Recording, replayFetch } from "./fixtures/replay.ts";
import { listLockfiles, readBlob } from "./github.ts";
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
