import { satisfies } from "semver";
import type { Manager, Package } from "./types.ts";

export type Fix =
  | { kind: "run"; command: string; fallback?: { file: string; snippet: string } }
  | { kind: "edit"; file: string; snippet: string }
  | { kind: "advice"; text: string };

const npmOverride = (name: string, fixed: string) => ({ file: "package.json", snippet: `"overrides": { "${name}": "^${fixed}" }` });
const pnpmOverride = (name: string, fixed: string) => ({ file: "package.json", snippet: `"pnpm": { "overrides": { "${name}": "^${fixed}" } }` });
const uvOverride = (name: string, fixed: string) => ({ file: "pyproject.toml", snippet: `[tool.uv]\noverride-dependencies = ["${name}>=${fixed}"]` });

/**
 * The exact upgrade command, checked against the real tools (2026-12-16):
 * `npm update foo` and `pnpm update foo` also move indirect copies, and
 * `uv lock --upgrade-package 'foo>=x'` fails with a clear message when a parent excludes x.
 */
export function upgradeFix({ manager, pkg, fixed }: { manager: Manager; pkg: Package; fixed: string }): Fix {
  const { name } = pkg;
  switch (manager) {
    case "npm": {
      if (pkg.direct) return { kind: "run", command: `npm install ${name}@${fixed}` };
      // npm records each parent's range, so we know whether an update can reach the fix.
      const fits = pkg.parents.every((p) => p.range === undefined || satisfies(fixed, p.range));
      return fits ? { kind: "run", command: `npm update ${name}` } : { kind: "edit", ...npmOverride(name, fixed) };
    }
    case "pnpm":
      return pkg.direct
        ? { kind: "run", command: `pnpm add ${name}@${fixed}` }
        : { kind: "run", command: `pnpm update ${name}`, fallback: pnpmOverride(name, fixed) };
    case "uv":
      return pkg.direct
        ? { kind: "run", command: `uv add '${name}>=${fixed}'` }
        : { kind: "run", command: `uv lock --upgrade-package '${name}>=${fixed}'`, fallback: uvOverride(name, fixed) };
    default: {
      const _exhaustive: never = manager;
      return _exhaustive;
    }
  }
}

/** A malicious package has no safe version: remove it, or the package that brings it in. */
export function removeFix({ manager, pkg }: { manager: Manager; pkg: Package }): Fix {
  if (!pkg.direct) {
    const parents = [...new Set(pkg.parents.map((p) => p.name))];
    return { kind: "advice", text: parents.length > 0 ? `It comes in through ${parents.join(", ")}. Remove or replace ${parents.length > 1 ? "them" : "it"}.` : "Remove the package that brings it in." };
  }
  const verb = { npm: "npm uninstall", pnpm: "pnpm remove", uv: "uv remove" }[manager];
  return { kind: "run", command: `${verb} ${pkg.name}` };
}
