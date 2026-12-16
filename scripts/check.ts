// Live check of a lockfile: `pnpm check <lockfile> [--record <name>]`.
// --record saves every HTTP response to src/core/fixtures/http/<name>.json for offline tests.
import { readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { parseArgs } from "node:util";
import { checkLockfile } from "../src/core/check.ts";
import { KEV_URL, parseKev } from "../src/core/sources.ts";
import type { Recording } from "../src/core/fixtures/replay.ts";
import { isRecord } from "../src/core/graph.ts";

const { positionals, values } = parseArgs({ allowPositionals: true, options: { record: { type: "string" } } });
const [file] = positionals;
if (!file) {
  console.error("Usage: pnpm check <lockfile> [--record <name>]");
  process.exit(1);
}

const recording: Recording = [];
const recordingFetch: typeof fetch = async (input, init) => {
  const response = await fetch(input, init);
  const json: unknown = await response.clone().json();
  const body = typeof init?.body === "string" ? init.body : undefined;
  recording.push({ method: init?.method ?? "GET", url: String(input), ...(body ? { body } : {}), status: response.status, json });
  return response;
};

const kevResponse = await fetch(KEV_URL);
const kevJson: unknown = await kevResponse.json();
const kev = parseKev(kevJson);

const result = await checkLockfile({ text: readFileSync(file, "utf8"), filename: basename(file), fetch: recordingFetch, kevLookup: async (cves) => new Set(cves.filter((c) => kev.cves.has(c))) });
if (result.kind !== "ok") {
  console.log(result.kind === "unsupported" ? result.reason : "Not a supported lockfile.");
  process.exit(result.kind === "unsupported" ? 0 : 1);
}

const order = ["act-now", "fix-week", "watching", "fine"];
console.log(`${result.manager}: ${result.packages.length} packages, ${result.findings.length} findings. KEV ${kev.released}, checked ${result.checkedAt}`);
for (const f of [...result.findings].sort((a, b) => order.indexOf(a.bucket) - order.indexOf(b.bucket))) {
  const fix = f.fix?.kind === "run" ? f.fix.command : f.fix?.kind === "edit" ? `${f.fix.file}: ${f.fix.snippet}` : f.fix?.text;
  console.log(`[${f.bucket}] rule ${f.rule} ${f.pkg.name}@${f.pkg.version}${f.fixed ? ` -> ${f.fixed}` : ""} (${f.pkg.scope}) ${f.osvId}: ${f.reason}${fix ? `\n    ${fix.replaceAll("\n", "\n    ")}` : ""}`);
}

if (values.record) {
  const cves = new Set(result.findings.flatMap((f) => f.ids));
  // Keep the real KEV shape, trimmed to the first entries plus any that match this lockfile.
  const all = isRecord(kevJson) && Array.isArray(kevJson.vulnerabilities) ? kevJson.vulnerabilities : [];
  const vulnerabilities = all.filter((v: unknown, i) => i < 3 || (isRecord(v) && typeof v.cveID === "string" && cves.has(v.cveID)));
  const trimmed = { ...(isRecord(kevJson) ? kevJson : {}), vulnerabilities };
  writeFileSync(`src/core/fixtures/http/${values.record}.json`, `${JSON.stringify({ kev: trimmed, http: recording }, null, 1)}\n`);
  console.log(`Recorded ${recording.length} responses to src/core/fixtures/http/${values.record}.json`);
}
