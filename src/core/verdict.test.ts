import { describe, expect, it } from "vitest";
import type { Finding } from "./findings.ts";
import type { Package } from "./types.ts";
import { advisoryId, epssMetric, groupRows, splitHeadline, summarize } from "./verdict.ts";

const pkg = (name: string): Package => ({
  ecosystem: "npm", name, version: "1.0.0", purl: `pkg:npm/${name}@1.0.0`, scope: "prod", direct: true, parents: [],
});
const finding = (name: string, over: Partial<Finding>): Finding => ({
  rule: 5, bucket: "fine", reason: "", pkg: pkg(name), osvId: `GHSA-${name}`, ids: [], summary: "", ...over,
});
const fixWeek = (name: string, fixed: string, epss: number) => finding(name, { rule: 4, bucket: "fix-week", fixed, epss });
const headline = (findings: Finding[]) => summarize({ manager: "npm", findings }).headline;

describe("summarize", () => {
  it("makes one card per package, with the highest fixed version", () => {
    const { actions } = summarize({ manager: "npm", findings: [fixWeek("axios", "1.2.0", 0.2), fixWeek("axios", "1.4.0", 0.1)] });
    expect(actions).toHaveLength(1);
    expect(actions[0]).toMatchObject({ fixed: "1.4.0", fix: { kind: "run", command: "npm install axios@1.4.0" } });
  });

  it("orders act-now first, then by EPSS, highest first", () => {
    const { actions } = summarize({
      manager: "npm",
      findings: [fixWeek("low", "2.0.0", 0.11), fixWeek("high", "2.0.0", 0.9), finding("kev", { rule: 2, bucket: "act-now", fixed: "2.0.0" })],
    });
    expect(actions.map((a) => a.pkg.name)).toEqual(["kev", "high", "low"]);
  });

  it("removes malware even when other findings have fixes", () => {
    const { actions } = summarize({ manager: "npm", findings: [finding("evil", { rule: 1, bucket: "act-now" }), fixWeek("evil", "2.0.0", 0.5)] });
    expect(actions[0]).toMatchObject({ bucket: "act-now", fix: { kind: "run", command: "npm uninstall evil" } });
  });

  it("splits fine findings into dev-only and low likelihood", () => {
    const { fine } = summarize({ manager: "npm", findings: [finding("a", { rule: 3 }), finding("b", { rule: 5 }), finding("c", { bucket: "watching" })] });
    expect([fine.dev.length, fine.lowLikelihood.length]).toEqual([1, 1]);
  });
});

describe("pasteHeadline", () => {
  it.each<[string, Finding[], string]>([
    ["all clear", [finding("a", {})], "Nothing to fix in this lockfile."],
    ["only watching", [finding("a", { bucket: "watching" }), finding("b", { bucket: "watching" })], "Nothing to fix. 2 things are being watched."],
    ["one to fix", [fixWeek("a", "2.0.0", 0.2)], "1 thing to fix in this lockfile."],
    ["two packages to fix", [fixWeek("a", "2.0.0", 0.2), fixWeek("b", "2.0.0", 0.2)], "2 things to fix in this lockfile."],
    ["malware", [finding("a", { rule: 1, bucket: "act-now" })], "Act now: malicious package in this lockfile."],
    ["known exploited", [finding("a", { rule: 2, bucket: "act-now", fixed: "2.0.0" })], "Act now: known exploited vulnerability in this lockfile."],
    ["two act now", [finding("a", { rule: 1, bucket: "act-now" }), finding("b", { rule: 2, bucket: "act-now" })], "Act now: 2 issues in this lockfile."],
    ["act now plus fixes", [finding("a", { rule: 1, bucket: "act-now" }), fixWeek("b", "2.0.0", 0.2)], "Act now: malicious package in this lockfile. 1 more thing to fix."],
  ])("%s", (_, findings, expected) => expect(headline(findings)).toBe(expected));
});

describe("Watching and Fine rows", () => {
  it("groups by project, then package, keeping first-seen order", () => {
    const rows = [
      { project: "api", finding: finding("pyasn1", { epss: 0.005 }) },
      { project: "web", finding: finding("ws", {}) },
      { project: "api", finding: finding("pyasn1", { osvId: "GHSA-two", epss: 0.009 }) },
    ];
    const blocks = groupRows(rows);
    expect(blocks.map((b) => [b.project, b.packages.map((p) => `${p.key} ${p.findings.length}`)])).toEqual([
      ["api", ["pyasn1@1.0.0 2"]],
      ["web", ["ws@1.0.0 1"]],
    ]);
  });

  it("shows the highest EPSS, or the severity when there is no score", () => {
    expect(epssMetric([finding("a", { epss: 0.005 }), finding("a", { epss: 0.031 })])).toBe("EPSS 3.1%");
    expect(epssMetric([finding("a", { severity: "HIGH" })])).toBe("No EPSS score yet · high");
    expect(epssMetric([finding("a", {})])).toBe("No EPSS score yet");
  });

  it("names an advisory by its CVE when it has one", () => {
    expect(advisoryId(finding("a", { ids: ["GHSA-x", "CVE-2026-1"] }))).toBe("CVE-2026-1");
    expect(advisoryId(finding("a", { ids: ["GHSA-x"] }))).toBe("GHSA-a");
  });
});

describe("splitHeadline", () => {
  it("puts the first sentence on its own and keeps the rest", () => {
    expect(splitHeadline("Act now: 3 issues in 3 projects. 4 more things to fix. 1 project not scanned.")).toEqual([
      "Act now: 3 issues in 3 projects.",
      "4 more things to fix. 1 project not scanned.",
    ]);
    expect(splitHeadline("Act now: malicious package in RAG (uv.lock). 2 more things to fix.")[0]).toBe("Act now: malicious package in RAG (uv.lock).");
    expect(splitHeadline("All 12 projects are fine this week.")).toEqual(["All 12 projects are fine this week.", ""]);
  });
});

