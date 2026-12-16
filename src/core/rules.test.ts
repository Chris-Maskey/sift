import { describe, expect, it } from "vitest";
import { type Signals, decide, formatEpss } from "./rules.ts";

const base: Signals = { malicious: false, inKev: false, scope: "prod", hasFix: true };

describe("decide: the five rules, first match wins", () => {
  it.each<[string, Partial<Signals>, number, string, string]>([
    ["malware beats everything, even dev scope", { malicious: true, inKev: true, scope: "dev" }, 1, "act-now", "Malicious package. Remove it."],
    ["KEV in prod", { inKev: true, epss: 0.001 }, 2, "act-now", "Known exploited (CISA KEV)."],
    ["KEV in prod with no fix", { inKev: true, hasFix: false }, 2, "act-now", "Known exploited (CISA KEV)."],
    ["KEV in dev is dev-only", { inKev: true, scope: "dev" }, 3, "fine", "Dev-only. Not shipped."],
    ["dev beats a high EPSS", { scope: "dev", epss: 0.9 }, 3, "fine", "Dev-only. Not shipped."],
    ["EPSS at the threshold", { epss: 0.1 }, 4, "fix-week", "EPSS 10%"],
    ["EPSS above the threshold", { epss: 0.234 }, 4, "fix-week", "EPSS 23%"],
    ["no EPSS, critical: fallback", { severity: "CRITICAL" }, 4, "fix-week", "No EPSS score yet. Severity: critical."],
    ["a low EPSS overrides a critical label", { epss: 0.004, severity: "CRITICAL" }, 5, "fine", "Low exploit likelihood (EPSS 0.4%)."],
    ["high EPSS but no fix", { epss: 0.5, hasFix: false }, 5, "watching", "No fix yet."],
    ["below the threshold", { epss: 0.099 }, 5, "fine", "Low exploit likelihood (EPSS 9.9%)."],
    ["no EPSS, no label: never fine", {}, 5, "watching", "Not scored yet."],
    ["no EPSS, high label", { severity: "HIGH" }, 5, "fine", "No EPSS score yet. Severity: high."],
  ])("%s", (_, signals, rule, bucket, reason) => {
    expect(decide({ ...base, ...signals })).toEqual({ rule, bucket, reason });
  });
});

describe("formatEpss", () => {
  it.each([[0.0004, "<0.1%"], [0.004, "0.4%"], [0.0999, "10.0%"], [0.234, "23%"], [1, "100%"]])("%f -> %s", (score, text) => {
    expect(formatEpss(score)).toBe(text);
  });
});
