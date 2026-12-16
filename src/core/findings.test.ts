import { describe, expect, it } from "vitest";
import { removeFix, upgradeFix } from "./commands.ts";
import { buildFindings, groupByAlias, smallestFix } from "./findings.ts";
import type { Vuln } from "./sources.ts";
import type { Package } from "./types.ts";

const pkg = (over: Partial<Package> = {}): Package => ({
  ecosystem: "npm", name: "foo", version: "1.0.0", purl: "pkg:npm/foo@1.0.0", scope: "prod", direct: true, parents: [], ...over,
});
const vuln = (over: Partial<Vuln> & { id: string }): Vuln => ({
  modified: "2026-01-01T00:00:00Z", aliases: [], summary: "", withdrawn: false, affected: [], ...over,
});

describe("groupByAlias", () => {
  it("merges transitive aliases into one group", () => {
    const groups = groupByAlias([
      vuln({ id: "GHSA-1", aliases: ["CVE-1"] }),
      vuln({ id: "PYSEC-1", aliases: ["CVE-1"] }),
      vuln({ id: "OTHER-1", aliases: ["PYSEC-1"] }),
      vuln({ id: "GHSA-2" }),
    ]);
    expect(groups.map((g) => g.map((v) => v.id).sort())).toEqual([["GHSA-1", "OTHER-1", "PYSEC-1"], ["GHSA-2"]]);
  });
});

describe("smallestFix", () => {
  const affected = (fixed: string[], name = "foo", ecosystem = "npm") => [{ ecosystem, name, fixed }];
  it("picks the smallest fixed version above the current one", () => {
    expect(smallestFix({ pkg: pkg({ version: "1.5.0" }), group: [vuln({ id: "A", affected: affected(["1.2.0", "2.0.0", "1.6.0"]) })] })).toBe("1.6.0");
  });
  it("returns undefined when no fix is above the current version", () => {
    expect(smallestFix({ pkg: pkg({ version: "3.0.0" }), group: [vuln({ id: "A", affected: affected(["2.0.0"]) })] })).toBeUndefined();
  });
  it("ignores other packages in the same record", () => {
    expect(smallestFix({ pkg: pkg(), group: [vuln({ id: "A", affected: affected(["1.1.0"], "bar") })] })).toBeUndefined();
  });
  it("compares PyPI versions with PEP 440 and normalized names", () => {
    const py = pkg({ ecosystem: "PyPI", name: "pyyaml", version: "5.3.1" });
    expect(smallestFix({ pkg: py, group: [vuln({ id: "A", affected: affected(["5.4", "5.4b1", "5.10"], "PyYAML", "PyPI") })] })).toBe("5.4b1");
  });
});

describe("fix commands", () => {
  it.each<[string, Parameters<typeof upgradeFix>[0], ReturnType<typeof upgradeFix>]>([
    ["npm direct", { manager: "npm", pkg: pkg(), fixed: "1.2.0" }, { kind: "run", command: "npm install foo@1.2.0" }],
    ["npm indirect, fix fits the parent's range", { manager: "npm", pkg: pkg({ direct: false, parents: [{ name: "bar", range: "^1.0.0" }] }), fixed: "1.2.0" }, { kind: "run", command: "npm update foo" }],
    ["npm indirect, fix outside the parent's range", { manager: "npm", pkg: pkg({ direct: false, parents: [{ name: "bar", range: "~1.0.0" }] }), fixed: "1.2.0" }, { kind: "edit", file: "package.json", snippet: `"overrides": { "foo": "^1.2.0" }` }],
    ["pnpm direct", { manager: "pnpm", pkg: pkg(), fixed: "1.2.0" }, { kind: "run", command: "pnpm add foo@1.2.0" }],
    ["pnpm indirect", { manager: "pnpm", pkg: pkg({ direct: false }), fixed: "1.2.0" }, { kind: "run", command: "pnpm update foo", fallback: { file: "package.json", snippet: `"pnpm": { "overrides": { "foo": "^1.2.0" } }` } }],
    ["uv direct", { manager: "uv", pkg: pkg({ ecosystem: "PyPI" }), fixed: "1.2" }, { kind: "run", command: "uv add 'foo>=1.2'" }],
    ["uv indirect", { manager: "uv", pkg: pkg({ ecosystem: "PyPI", direct: false }), fixed: "1.2" }, { kind: "run", command: "uv lock --upgrade-package 'foo>=1.2'", fallback: { file: "pyproject.toml", snippet: `[tool.uv]\noverride-dependencies = ["foo>=1.2"]` } }],
  ])("%s", (_, input, expected) => expect(upgradeFix(input)).toEqual(expected));

  it("removes a direct malicious package, and names the parent of an indirect one", () => {
    expect(removeFix({ manager: "pnpm", pkg: pkg() })).toEqual({ kind: "run", command: "pnpm remove foo" });
    expect(removeFix({ manager: "npm", pkg: pkg({ direct: false, parents: [{ name: "bar" }] }) })).toEqual({ kind: "advice", text: "It comes in through bar. Remove or replace it." });
  });
});

describe("buildFindings", () => {
  const p = pkg();
  const run = (vulns: Vuln[], extra: { kev?: string[]; epss?: [string, number][] } = {}) =>
    buildFindings({
      manager: "npm",
      packages: [p],
      osv: new Map([[p.purl, vulns.map((v) => ({ id: v.id }))]]),
      vulns: new Map(vulns.map((v) => [v.id, v])),
      kev: new Set(extra.kev ?? []),
      epss: new Map(extra.epss ?? []),
    });

  it("merges aliases into one finding, takes the highest EPSS, and prefers the GHSA ID", () => {
    const [finding, ...rest] = run(
      [vuln({ id: "OSV-1", aliases: ["CVE-1"], affected: [{ ecosystem: "npm", name: "foo", fixed: ["1.1.0"] }] }), vuln({ id: "GHSA-1", aliases: ["CVE-1", "CVE-2"], severity: "HIGH" })],
      { epss: [["CVE-1", 0.02], ["CVE-2", 0.3]] },
    );
    expect(rest).toEqual([]);
    expect(finding).toMatchObject({ osvId: "GHSA-1", epss: 0.3, severity: "HIGH", fixed: "1.1.0", bucket: "fix-week", fix: { kind: "run", command: "npm install foo@1.1.0" } });
  });

  it("drops withdrawn records", () => {
    expect(run([vuln({ id: "GHSA-1", withdrawn: true })])).toEqual([]);
  });

  it("joins KEV through aliases", () => {
    expect(run([vuln({ id: "GHSA-1", aliases: ["CVE-9"] })], { kev: ["CVE-9"] })[0]).toMatchObject({ rule: 2, bucket: "act-now", fix: { kind: "advice" } });
  });

  it("flags a MAL- record as malware with a remove command", () => {
    expect(run([vuln({ id: "MAL-2026-1" })])[0]).toMatchObject({ rule: 1, osvId: "MAL-2026-1", fix: { kind: "run", command: "npm uninstall foo" } });
  });

  it("gives no command for fine and watching findings", () => {
    expect(run([vuln({ id: "GHSA-1", aliases: ["CVE-1"] })], { epss: [["CVE-1", 0.5]] })[0]).toMatchObject({ bucket: "watching" });
    expect(run([vuln({ id: "GHSA-1", aliases: ["CVE-1"] })], { epss: [["CVE-1", 0.5]] })[0]?.fix).toBeUndefined();
  });
});
