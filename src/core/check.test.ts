import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkLockfile } from "./check.ts";
import { type Recording, replayFetch } from "./fixtures/replay.ts";
import { isRecord } from "./graph.ts";
import { parseKev } from "./sources.ts";

const read = (path: string) => readFileSync(new URL(`./fixtures/${path}`, import.meta.url), "utf8");

// Recorded with `pnpm check <lockfile> --record <name>` on 2026-12-16. Advisory data will drift
// from today's; re-record when OSV changes matter. Tests never touch the network.
function load(name: string): { http: Recording; kev: Set<string> } {
  const json: unknown = JSON.parse(read(`http/${name}.json`));
  if (!isRecord(json) || !Array.isArray(json.http)) throw new Error(`bad recording ${name}`);
  return { http: json.http.filter(isRecord).map((r) => ({
    method: String(r.method), url: String(r.url), status: Number(r.status), json: r.json,
    ...(typeof r.body === "string" ? { body: r.body } : {}),
  })), kev: parseKev(json.kev).cves };
}

async function verdict(lockfile: string, recording: string) {
  const { http, kev } = load(recording);
  const result = await checkLockfile({ text: read(lockfile), fetch: replayFetch(http), kevLookup: async (cves) => new Set(cves.filter((c) => kev.has(c))), now: () => new Date("2026-12-16T00:00:00Z") });
  if (result.kind !== "ok") throw new Error(result.kind);
  const act = result.findings.filter((f) => f.bucket === "act-now" || f.bucket === "fix-week");
  return { result, act: act.map((f) => `${f.pkg.name}@${f.pkg.version} -> ${f.fixed} ${f.fix?.kind === "run" ? f.fix.command : ""}`).sort() };
}

describe("checkLockfile on recorded OSV, KEV and EPSS data", () => {
  it.each([
    ["package-lock.v2.json", "npm install"],
    ["package-lock.v3.json", "npm install"],
    ["pnpm-lock.v6.yaml", "pnpm add"],
    ["pnpm-lock.v9.yaml", "pnpm add"],
  ])("%s: 2 things to fix, everything else is fine", async (lockfile, install) => {
    const { result, act } = await verdict(lockfile, "npm");
    expect(act).toEqual([`axios@0.21.1 -> 0.32.0 ${install} axios@0.32.0`, `lodash@4.17.20 -> 4.17.21 ${install} lodash@4.17.21`]);
    expect(result.findings.filter((f) => f.pkg.scope === "dev").every((f) => f.rule === 3)).toBe(true);
    expect(result.findings).toHaveLength(33);
  });

  it("uv.lock: nothing to fix", async () => {
    const { result, act } = await verdict("uv.lock", "uv");
    expect(act).toEqual([]);
    expect(result.findings.map((f) => f.bucket).every((b) => b === "fine")).toBe(true);
  });

  it("returns the parse result for an unsupported file without calling the network", async () => {
    const result = await checkLockfile({ text: "", filename: "yarn.lock", fetch: replayFetch([]), kevLookup: async () => new Set() });
    expect(result.kind).toBe("unsupported");
  });

  it("throws when OSV fails, so the caller can show 'no verdict'", async () => {
    const failing: typeof fetch = async () => new Response("down", { status: 503 });
    await expect(checkLockfile({ text: read("uv.lock"), fetch: failing, kevLookup: async () => new Set() })).rejects.toMatchObject({ source: "osv" });
  });
});
