/** Every key reachable from the roots through `edges`, roots included. */
export function reachable(roots: Iterable<string>, edges: ReadonlyMap<string, readonly string[]>): Set<string> {
  const seen = new Set<string>();
  const stack = [...roots];
  for (let key = stack.pop(); key !== undefined; key = stack.pop()) {
    if (seen.has(key)) continue;
    seen.add(key);
    stack.push(...(edges.get(key) ?? []));
  }
  return seen;
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const stringEntries = (value: unknown): [string, string][] =>
  isRecord(value) ? Object.entries(value).filter((e): e is [string, string] => typeof e[1] === "string") : [];
