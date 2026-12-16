import { satisfies } from "semver";
import { isRecord, stringEntries } from "./graph.ts";
import { toPurl } from "./purl.ts";
import type { Package, ParseResult } from "./types.ts";

const DEP_FIELDS = ["dependencies", "optionalDependencies", "peerDependencies"] as const;

/** package-lock.json, lockfileVersion 2 and 3. npm marks each entry with `dev: true` when it is dev-only. */
export function parseNpmLock(json: unknown): ParseResult {
  if (!isRecord(json) || !isRecord(json.packages)) {
    if (isRecord(json) && json.lockfileVersion === 1) {
      return { kind: "unsupported", reason: "This package-lock.json is version 1. Run `npm install` with npm 7 or later to upgrade it." };
    }
    return { kind: "unrecognized" };
  }

  const root = isRecord(json.packages[""]) ? json.packages[""] : {};
  const rootDeps = new Set(
    [...DEP_FIELDS, "devDependencies"].flatMap((field) => stringEntries(root[field]).map(([name]) => name)),
  );

  const parents = new Map<string, { name: string; range: string }[]>();
  const entries: { path: string; name: string; entry: Record<string, unknown> }[] = [];
  for (const [path, entry] of Object.entries(json.packages)) {
    const at = path.lastIndexOf("node_modules/");
    if (at === -1 || !isRecord(entry) || entry.link === true) continue;
    const name = path.slice(at + "node_modules/".length);
    entries.push({ path, name, entry });
    for (const field of DEP_FIELDS) {
      for (const [child, range] of stringEntries(entry[field])) {
        parents.set(child, [...(parents.get(child) ?? []), { name, range }]);
      }
    }
  }

  const packages: Package[] = [];
  for (const { path, name, entry } of entries) {
    const { version, resolved } = entry;
    if (typeof version !== "string") continue;
    // git and local deps are not registry releases, so OSV has nothing to match.
    if (typeof resolved === "string" && !resolved.startsWith("http")) continue;
    packages.push({
      ecosystem: "npm",
      name,
      version,
      purl: toPurl({ ecosystem: "npm", name, version }),
      // `devOptional` can still ship as an optional dependency, so only `dev` counts as dev.
      scope: entry.dev === true ? "dev" : "prod",
      direct: path === `node_modules/${name}` && rootDeps.has(name),
      // Two copies of one name can exist; a parent uses the copy that fits its range.
      parents: (parents.get(name) ?? []).filter((p) => satisfies(version, p.range)),
    });
  }
  return { kind: "ok", manager: "npm", packages };
}
