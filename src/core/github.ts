import { isRecord } from "./graph.ts";
import { GITHUB_API, SourceError, getJson, records } from "./sources.ts";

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
  let json: unknown;
  try {
    json = await getJson({ fetch, url: `${GITHUB_API}/repos/${repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`, init: { headers: headers(token) } });
  } catch (error) {
    // An empty repo has no commits, and GitHub answers 409.
    if (error instanceof SourceError && error.status === 409) return { lockfiles: [], truncated: false };
    throw error;
  }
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

/** The PKCS#1 RSA key GitHub issues, wrapped as PKCS#8: the only RSA private key format Web Crypto imports. */
function pkcs8(pem: string): Uint8Array<ArrayBuffer> {
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----|\s/g, "")), (c) => c.charCodeAt(0));
  if (!pem.includes("BEGIN RSA PRIVATE KEY")) return der;
  const length = (n: number) => (n < 0x80 ? [n] : n < 0x100 ? [0x81, n] : [0x82, n >> 8, n & 0xff]);
  const rsaEncryption = [0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00];
  const body = [0x02, 0x01, 0x00, ...rsaEncryption, 0x04, ...length(der.length), ...der];
  return Uint8Array.from([0x30, ...length(body.length), ...body]);
}

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const jsonPart = (value: object) => base64url(new TextEncoder().encode(JSON.stringify(value)));

/** The GitHub App's JWT (RS256), valid for 9 minutes. Backdated 60s for clock drift, as GitHub advises. */
export async function appJwt({ appId, privateKey, now }: { appId: string; privateKey: string; now: number }): Promise<string> {
  const key = await crypto.subtle.importKey("pkcs8", pkcs8(privateKey), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const iat = Math.floor(now / 1000) - 60;
  const data = `${jsonPart({ alg: "RS256", typ: "JWT" })}.${jsonPart({ iat, exp: iat + 600, iss: appId })}`;
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(data));
  return `${data}.${base64url(new Uint8Array(signature))}`;
}

/** A one-hour token for one installation, with the App's read-only permissions. */
export async function installationToken({ fetch, jwt, installationId }: { fetch: Fetch; jwt: string; installationId: number }): Promise<string> {
  const json = await getJson({ fetch, url: `${GITHUB_API}/app/installations/${installationId}/access_tokens`, init: { method: "POST", headers: headers(jwt) } });
  if (!isRecord(json) || typeof json.token !== "string") throw new SourceError("github", `No token for installation ${installationId}`);
  return json.token;
}

/** Repos the user picked for this installation, with their default branch. */
export async function listRepos({ fetch, token }: { fetch: Fetch; token: string }): Promise<{ repo: string; branch: string }[]> {
  const repos: { repo: string; branch: string }[] = [];
  for (let page = 1; ; page++) {
    const json = await getJson({ fetch, url: `${GITHUB_API}/installation/repositories?per_page=100&page=${page}`, init: { headers: headers(token) } });
    const batch = isRecord(json) ? records(json.repositories) : [];
    for (const { full_name: repo, default_branch: branch } of batch) {
      if (typeof repo === "string" && typeof branch === "string") repos.push({ repo, branch });
    }
    if (batch.length < 100) return repos;
  }
}

/** IDs of the App's installations that this user (by their GitHub user token) can access. */
export async function userInstallationIds({ fetch, token }: { fetch: Fetch; token: string }): Promise<number[]> {
  const ids: number[] = [];
  for (let page = 1; ; page++) {
    const json = await getJson({ fetch, url: `${GITHUB_API}/user/installations?per_page=100&page=${page}`, init: { headers: headers(token) } });
    const batch = isRecord(json) ? records(json.installations) : [];
    for (const { id } of batch) if (typeof id === "number") ids.push(id);
    if (batch.length < 100) return ids;
  }
}

/**
 * One user's project names, in input order: "repo", or "repo/folder" for a nested lockfile.
 * Two lockfiles in one folder add the file name, "RAG (uv.lock)"; two repos with one name add the owner.
 */
export function projectNames(projects: readonly { repo: string; path: string }[]): string[] {
  const unique = (names: string[], better: (i: number) => string) =>
    names.map((name, i) => (names.indexOf(name) === names.lastIndexOf(name) ? name : better(i)));
  const at = (i: number) => projects[i] ?? { repo: "", path: "" };
  const inFolder = (repo: string, path: string) => {
    const folder = path.split("/").slice(0, -1).join("/");
    return folder ? `${repo}/${folder}` : repo;
  };
  const file = (i: number) => ` (${at(i).path.split("/").at(-1)})`;
  const short = projects.map(({ repo, path }) => inFolder(repo.split("/").at(-1) ?? repo, path));
  const withFile = unique(short, (i) => `${short[i]}${file(i)}`);
  const full = projects.map(({ repo, path }) => inFolder(repo, path));
  return unique(withFile, (i) => `${full[i]}${full.indexOf(full[i] ?? "") === full.lastIndexOf(full[i] ?? "") ? "" : file(i)}`);
}
