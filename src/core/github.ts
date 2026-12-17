import { isRecord } from "./graph.ts";
import { GITHUB_API, getJson, records } from "./sources.ts";

type Fetch = typeof globalThis.fetch;
export type LockfileRef = { path: string; sha: string };

/** Lockfiles we read, plus the ones we report as not supported (README, Supported lockfiles). */
const LOCKFILE_NAMES = new Set(["package-lock.json", "pnpm-lock.yaml", "uv.lock", "yarn.lock", "poetry.lock"]);

const headers = (token: string) => ({
  accept: "application/vnd.github+json",
  authorization: `Bearer ${token}`,
  "x-github-api-version": "2022-11-28",
  "user-agent": "quiet-deps",
});

/**
 * Lockfile paths and blob SHAs in one commit of a repo, from one tree request. Skips `node_modules`
 * and empty files. The blob SHA lets the caller skip unchanged files before reading any content.
 */
export async function listLockfiles({ fetch, token, repo, ref }: { fetch: Fetch; token: string; repo: string; ref: string }): Promise<{ lockfiles: LockfileRef[]; truncated: boolean }> {
  const json = await getJson({ fetch, url: `${GITHUB_API}/repos/${repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`, init: { headers: headers(token) } });
  const lockfiles = (isRecord(json) ? records(json.tree) : []).flatMap((e): LockfileRef[] => {
    const { path, sha, type, size } = e;
    if (type !== "blob" || typeof path !== "string" || typeof sha !== "string" || size === 0) return [];
    const parts = path.split("/");
    return LOCKFILE_NAMES.has(parts.at(-1) ?? "") && !parts.includes("node_modules") ? [{ path, sha }] : [];
  });
  // shortcut: a truncated tree (over ~100,000 entries) misses lockfiles; walk subtrees when a user hits it.
  return { lockfiles, truncated: isRecord(json) && json.truncated === true };
}

/** One file's text by blob SHA. GitHub returns base64; lockfiles are UTF-8. */
export async function readBlob({ fetch, token, repo, sha }: { fetch: Fetch; token: string; repo: string; sha: string }): Promise<string> {
  const json = await getJson({ fetch, url: `${GITHUB_API}/repos/${repo}/git/blobs/${sha}`, init: { headers: headers(token) } });
  if (!isRecord(json) || json.encoding !== "base64" || typeof json.content !== "string") throw new Error(`Blob ${sha} in ${repo} is not base64`);
  return new TextDecoder().decode(Uint8Array.from(atob(json.content.replace(/\n/g, "")), (c) => c.charCodeAt(0)));
}
