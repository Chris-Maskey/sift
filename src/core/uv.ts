import { parse } from "smol-toml";
import { isRecord, reachable } from "./graph.ts";
import { normalizePypiName, toPurl } from "./purl.ts";
import type { Package, ParseResult } from "./types.ts";

type Dep = { name: string; version?: string; extras: string[] };
type Entry = { name: string; version: string; source: Record<string, unknown>; deps: Dep[]; optional: Map<string, Dep[]>; dev: Dep[] };

function toDeps(value: unknown): Dep[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((d: unknown) => {
    if (!isRecord(d) || typeof d.name !== "string") return [];
    const extras = Array.isArray(d.extra) ? d.extra.filter((e): e is string => typeof e === "string") : [];
    return [{ name: d.name, extras, ...(typeof d.version === "string" ? { version: d.version } : {}) }];
  });
}

const groups = (value: unknown): Map<string, Dep[]> =>
  new Map(isRecord(value) ? Object.entries(value).map(([group, deps]) => [group, toDeps(deps)]) : []);

/**
 * uv.lock. Workspace members (virtual, editable or workspace sources) are the roots.
 * Their dependencies and extras are prod; their dependency groups are dev.
 * uv.lock records no parent ranges.
 */
export function parseUvLock(text: string): ParseResult {
  let doc: unknown;
  try {
    doc = parse(text);
  } catch {
    return { kind: "unrecognized" };
  }
  if (!isRecord(doc) || !Array.isArray(doc.package)) return { kind: "unrecognized" };
  if (doc.version !== 1) {
    return { kind: "unsupported", reason: `uv.lock version ${String(doc.version)} isn't supported yet.` };
  }

  const entries: Entry[] = doc.package.flatMap((p: unknown) => {
    if (!isRecord(p) || typeof p.name !== "string" || typeof p.version !== "string" || !isRecord(p.source)) return [];
    return [{
      name: p.name,
      version: p.version,
      source: p.source,
      deps: toDeps(p.dependencies),
      optional: groups(p["optional-dependencies"]),
      dev: [...groups(p["dev-dependencies"]).values()].flat(),
    }];
  });

  const key = (e: Pick<Entry, "name" | "version">) => `${e.name}@${e.version}`;
  const targets = (dep: Dep): Entry[] => entries.filter((e) => e.name === dep.name && (!dep.version || e.version === dep.version));
  // A dependency with extras also pulls in those extras' optional dependencies.
  const expand = (deps: Dep[]): string[] =>
    deps.flatMap((dep) => targets(dep).flatMap((t) => [key(t), ...expand(dep.extras.flatMap((x) => t.optional.get(x) ?? []))]));

  const members = entries.filter((e) => "virtual" in e.source || "editable" in e.source || "workspace" in e.source);
  const prodRoots = members.flatMap((m) => [key(m), ...expand([...m.deps, ...[...m.optional.values()].flat()])]);
  const edges = new Map(entries.map((e) => [key(e), expand(e.deps)]));
  const prod = reachable(prodRoots, edges);
  const directNames = new Set(members.flatMap((m) => [...m.deps, ...[...m.optional.values()].flat(), ...m.dev].map((d) => d.name)));

  const packages: Package[] = entries
    .filter((e) => "registry" in e.source)
    .map((e) => ({
      ecosystem: "PyPI",
      name: e.name,
      version: e.version,
      purl: toPurl({ ecosystem: "PyPI", name: e.name, version: e.version }),
      scope: prod.has(key(e)) ? "prod" : "dev",
      direct: directNames.has(e.name),
      parents: entries.filter((p) => !members.includes(p) && p.deps.some((d) => normalizePypiName(d.name) === normalizePypiName(e.name))).map((p) => ({ name: p.name })),
    }));
  return { kind: "ok", manager: "uv", packages };
}
