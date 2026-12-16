export type Ecosystem = "npm" | "PyPI";
export type Manager = "npm" | "pnpm" | "uv";
export type Scope = "prod" | "dev";

export type Package = {
  ecosystem: Ecosystem;
  name: string;
  version: string;
  purl: string;
  scope: Scope;
  direct: boolean;
  /** Packages that depend on this one, with the range they ask for when the lockfile records it (npm only). */
  parents: { name: string; range?: string }[];
};

export type ParseResult =
  | { kind: "ok"; manager: Manager; packages: Package[] }
  | { kind: "unsupported"; reason: string }
  | { kind: "unrecognized" };
