import { parseAllDocuments } from "yaml";
import { isRecord, reachable, stringEntries } from "./graph.ts";
import { toPurl } from "./purl.ts";
import type { Package, ParseResult } from "./types.ts";

type Node = { name: string; version: string; deps: string[] };

/** "/@scope/name@1.2.3(peer@1.0.0)" -> { name: "@scope/name", version: "1.2.3" } */
function splitKey(key: string): { name: string; version: string } | undefined {
  const bare = key.replace(/^\//, "").replace(/\(.*$/, "");
  const at = bare.lastIndexOf("@");
  if (at <= 0) return undefined;
  return { name: bare.slice(0, at), version: bare.slice(at + 1) };
}

/** A dependency reference is a version, or a link/file/git source that is not on the registry. */
const isRegistryVersion = (version: string): boolean => /^\d/.test(version);

const depKeys = (deps: unknown, prefix: string): string[] =>
  stringEntries(deps)
    .filter(([, version]) => isRegistryVersion(version))
    .map(([name, version]) => `${prefix}${name}@${version}`);

/**
 * pnpm-lock.yaml, lockfile v6 and v9 (pnpm 8 to 12). A package is prod when a path from any importer's
 * `dependencies` or `optionalDependencies` reaches it. pnpm records no parent ranges.
 */
export function parsePnpmLock(text: string): ParseResult {
  let doc: unknown;
  try {
    // pnpm 11+ writes two documents: pnpm's own env lockfile, then the project's. The project's is last.
    const docs = parseAllDocuments(text);
    const last = Array.isArray(docs) ? docs.at(-1) : undefined;
    if (!last || last.errors.length > 0) return { kind: "unrecognized" };
    doc = last.toJS();
  } catch {
    return { kind: "unrecognized" };
  }
  if (!isRecord(doc)) return { kind: "unrecognized" };
  const version = String(doc.lockfileVersion ?? "");
  const major = Number.parseInt(version, 10);
  if (major !== 6 && major !== 9) {
    return version
      ? { kind: "unsupported", reason: `pnpm lockfile version ${version} isn't supported yet. We read versions 6 and 9 (pnpm 8 and later).` }
      : { kind: "unrecognized" };
  }

  // v6 keys start with "/"; v9 keys do not. v9 keeps the edges in `snapshots`.
  const prefix = major === 6 ? "/" : "";
  const nodeSource = major === 6 ? doc.packages : doc.snapshots;
  const importers = isRecord(doc.importers) ? Object.values(doc.importers) : [doc];

  const versionOf = (spec: unknown): unknown => (isRecord(spec) ? spec.version : spec);
  const importerDeps = (field: string): [string, string][] =>
    importers.flatMap((importer) =>
      isRecord(importer) && isRecord(importer[field])
        ? Object.entries(importer[field]).flatMap(([name, spec]) => {
            const v = versionOf(spec);
            return typeof v === "string" ? [[name, v] as [string, string]] : [];
          })
        : [],
    );
  const prodDeps = [...importerDeps("dependencies"), ...importerDeps("optionalDependencies")];
  const devDeps = importerDeps("devDependencies");
  const toKeys = (deps: [string, string][]) => depKeys(Object.fromEntries(deps), prefix);
  const directIds = new Set([...prodDeps, ...devDeps].map(([name, v]) => `${name}@${v.replace(/\(.*$/, "")}`));

  const nodes = new Map<string, Node>();
  const meta = isRecord(doc.packages) ? doc.packages : {};
  for (const [key, entry] of Object.entries(isRecord(nodeSource) ? nodeSource : {})) {
    const parsed = splitKey(key);
    if (!parsed || !isRegistryVersion(parsed.version) || !isRecord(entry)) continue;
    // Peers are installed by whoever provides them, so a peer edge says nothing about scope.
    const info = major === 6 ? entry : meta[`${parsed.name}@${parsed.version}`];
    const peers = new Set(isRecord(info) ? stringEntries(info.peerDependencies).map(([name]) => name) : []);
    const deps = Object.fromEntries(
      [...stringEntries(entry.dependencies), ...stringEntries(entry.optionalDependencies)].filter(([name]) => !peers.has(name)),
    );
    nodes.set(key, { ...parsed, deps: depKeys(deps, prefix) });
  }

  const prod = reachable(toKeys(prodDeps), new Map([...nodes].map(([key, node]) => [key, node.deps])));
  const prodIds = new Set([...prod].flatMap((key) => {
    const node = nodes.get(key) ?? splitKey(key);
    return node ? [`${node.name}@${node.version}`] : [];
  }));

  const parents = new Map<string, string[]>();
  for (const node of nodes.values()) {
    for (const dep of node.deps) {
      const child = splitKey(dep);
      if (!child) continue;
      const childId = `${child.name}@${child.version}`;
      parents.set(childId, [...new Set([...(parents.get(childId) ?? []), node.name])]);
    }
  }

  // Peer variants share one name@version; keep one package each.
  const packages = new Map<string, Package>();
  for (const { name, version } of nodes.values()) {
    const id = `${name}@${version}`;
    if (packages.has(id)) continue;
    packages.set(id, {
      ecosystem: "npm",
      name,
      version,
      purl: toPurl({ ecosystem: "npm", name, version }),
      scope: prodIds.has(id) ? "prod" : "dev",
      direct: directIds.has(id),
      parents: (parents.get(id) ?? []).map((parent) => ({ name: parent })),
    });
  }
  return { kind: "ok", manager: "pnpm", packages: [...packages.values()] };
}
