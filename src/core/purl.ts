import type { Ecosystem } from "./types.ts";

/** PEP 503 normalization, which the purl spec uses for PyPI names. */
export const normalizePypiName = (name: string): string =>
  name.toLowerCase().replace(/[-_.]+/g, "-");

export function toPurl({ ecosystem, name, version }: { ecosystem: Ecosystem; name: string; version: string }): string {
  if (ecosystem === "PyPI") return `pkg:pypi/${normalizePypiName(name)}@${encodeURIComponent(version)}`;
  // npm scopes keep their slash; the "@" of a scope is percent-encoded.
  const encoded = name.startsWith("@") ? `%40${name.slice(1)}` : name;
  return `pkg:npm/${encoded}@${encodeURIComponent(version)}`;
}
