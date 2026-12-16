import type { Scope } from "./types.ts";

/** Rule 4 cutoff. Tune it with real data (see README, Verdict rules). */
export const EPSS_THRESHOLD = 0.1;

export type Bucket = "act-now" | "fix-week" | "watching" | "fine";
export type Decision = { rule: 1 | 2 | 3 | 4 | 5; bucket: Bucket; reason: string };

export type Signals = {
  malicious: boolean;
  inKev: boolean;
  scope: Scope;
  hasFix: boolean;
  /** Highest EPSS score of the finding's CVEs, if any has one. */
  epss?: number;
  /** GHSA severity label, if any record has one. */
  severity?: string;
};

export function formatEpss(score: number): string {
  const pct = score * 100;
  if (pct < 0.1) return "<0.1%";
  return pct < 10 ? `${pct.toFixed(1)}%` : `${Math.round(pct)}%`;
}

/** The five verdict rules, in order. The first match wins. */
export function decide({ malicious, inKev, scope, hasFix, epss, severity }: Signals): Decision {
  if (malicious) return { rule: 1, bucket: "act-now", reason: "Malicious package. Remove it." };
  if (inKev && scope === "prod") return { rule: 2, bucket: "act-now", reason: "Known exploited (CISA KEV)." };
  if (scope === "dev") return { rule: 3, bucket: "fine", reason: "Dev-only. Not shipped." };
  if (hasFix && (epss !== undefined ? epss >= EPSS_THRESHOLD : severity === "CRITICAL")) {
    return { rule: 4, bucket: "fix-week", reason: epss !== undefined ? `EPSS ${formatEpss(epss)}` : "No EPSS score yet. Severity: critical." };
  }
  if (!hasFix) return { rule: 5, bucket: "watching", reason: "No fix yet." };
  if (epss !== undefined) return { rule: 5, bucket: "fine", reason: `Low exploit likelihood (EPSS ${formatEpss(epss)}).` };
  // Never call an unscored finding fine without some evidence.
  if (severity === undefined) return { rule: 5, bucket: "watching", reason: "Not scored yet." };
  return { rule: 5, bucket: "fine", reason: `No EPSS score yet. Severity: ${severity.toLowerCase()}.` };
}
