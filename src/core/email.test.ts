import { describe, expect, it } from "vitest";
import { emailHtml } from "./email-html.ts";
import { alertEmail, emailText, noVerdictEmail, type ProjectVerdict, projectsHeadline, weeklyEmail } from "./email.ts";
import type { Finding } from "./findings.ts";
import type { Package } from "./types.ts";
import { summarize } from "./verdict.ts";

const pkg = (name: string): Package => ({
  ecosystem: "npm", name, version: "1.0.0", purl: `pkg:npm/${name}@1.0.0`, scope: "prod", direct: true, parents: [],
});
const f = (name: string, over: Partial<Finding>): Finding => ({
  rule: 5, bucket: "fine", reason: "Low exploit likelihood (EPSS 0.4%).", pkg: pkg(name), osvId: `GHSA-${name}`, ids: [], summary: "", epss: 0.004, ...over,
});
const mal = (name: string) => f(name, { rule: 1, bucket: "act-now", reason: "Malicious package. Remove it.", osvId: `MAL-${name}` });
const kev = (name: string) => f(name, { rule: 2, bucket: "act-now", reason: "Known exploited (CISA KEV).", fixed: "2.0.0" });
const fix = (name: string) => f(name, { rule: 4, bucket: "fix-week", reason: "EPSS 21%", fixed: "2.0.0", epss: 0.21 });
const watch = (name: string) => f(name, { rule: 5, bucket: "watching", reason: "No fix yet." });
const project = (name: string, findings: Finding[] = []): ProjectVerdict => ({
  name, lockfile: "package-lock.json", blobSha: "abc1234def", packages: 10, verdict: summarize({ manager: "npm", findings }),
});
const fine = (n: number) => Array.from({ length: n }, (_, i) => project(`app-${i}`, [f(`ok${i}`, {})]));
const headline = (projects: ProjectVerdict[], notScanned = 0) => projectsHeadline({ projects, notScanned });

describe("projectsHeadline (docs/ui.md, Headline templates)", () => {
  it.each([
    ["Act now, one malicious", [project("api-server", [mal("evil")]), ...fine(2)], 0, "Act now: malicious package in api-server."],
    ["Act now, one known exploited", [project("api-server", [kev("log")])], 0, "Act now: known exploited vulnerability in api-server."],
    ["Act now, several", [project("api-server", [mal("evil")]), project("web", [kev("log")])], 0, "Act now: 2 issues in 2 projects."],
    ["Act now plus fixes", [project("api-server", [mal("evil"), fix("axios"), fix("lodash")])], 0, "Act now: malicious package in api-server. 2 more things to fix."],
    ["Things to fix, one project", [project("api-server", [fix("axios")]), ...fine(11)], 0, "1 thing to fix in api-server. 11 projects are fine."],
    ["Things to fix, several", [project("api-server", [fix("a"), fix("b")]), project("web", [fix("c")]), ...fine(10)], 0, "3 things to fix in 2 projects. 10 projects are fine."],
    ["Only Watching", [project("api-server", [watch("a"), watch("b")]), ...fine(11)], 0, "Nothing to fix. 2 things are being watched in 1 project. 11 projects are fine."],
    ["All clear", fine(12), 0, "All 12 projects are fine this week."],
    ["All clear, one project", fine(1), 0, "Your project is fine this week."],
    ["All clear, some not scanned", fine(12), 1, "12 of 13 projects are fine this week. 1 project not scanned."],
    ["Other case with not scanned", [project("api-server", [fix("axios")]), ...fine(1)], 2, "1 thing to fix in api-server. 1 project is fine. 2 projects not scanned."],
  ])("%s", (_, projects, notScanned, expected) => {
    expect(headline(projects, notScanned)).toBe(expected);
  });
});

describe("weeklyEmail", () => {
  it("shows every Act now card, fills to 3 with fixes, and counts the rest", () => {
    const email = weeklyEmail({
      projects: [project("api-server", [mal("a"), kev("b"), fix("c"), fix("d"), fix("e")])],
      notScanned: [], changed: [], checkedAt: "Mon 14 Dec, 07:00 UTC",
    });
    if (email.kind !== "weekly") throw new Error(email.kind);
    expect(email.cards.map((c) => c.name)).toEqual(["a", "b", "c"]);
    expect(email.moreToFix).toBe(2);
    expect(email.subject).toBe("Quiet Deps: Act now: 2 issues in api-server. 3 more things to fix.");
  });

  it("groups Fine rows by project and package, highest EPSS first, like the app", () => {
    const email = weeklyEmail({
      projects: [project("api", [f("a", { epss: 0.01, ids: ["CVE-1"] }), f("b", { epss: 0.05 }), f("a", { osvId: "GHSA-a2", ids: ["CVE-2"], epss: 0.02 })])],
      notScanned: [], changed: [], checkedAt: "now",
    });
    if (email.kind !== "weekly") throw new Error(email.kind);
    expect(email.fine).toEqual([
      expect.objectContaining({
        title: "Low exploit likelihood.",
        count: 2,
        projects: [{ project: "api", packages: [
          { name: "b", version: "1.0.0", ids: ["GHSA-b"], note: "EPSS 5.0%" },
          { name: "a", version: "1.0.0", ids: ["CVE-1", "CVE-2"], note: "EPSS 2.0%" },
        ] }],
      }),
    ]);
  });

  it("keeps at most 10 rows per Fine group and counts the rest", () => {
    const email = weeklyEmail({ projects: [project("api-server", Array.from({ length: 12 }, (_, i) => f(`p${i}`, {})))], notScanned: [], changed: [], checkedAt: "now" });
    if (email.kind !== "weekly") throw new Error(email.kind);
    expect(email.fine).toEqual([expect.objectContaining({ title: "Low exploit likelihood.", count: 12, more: 2 })]);
    expect(email.fine[0]?.projects.flatMap((p) => p.packages)).toHaveLength(10);
    expect(email.preheader).toBe("Nothing to do. 1 project checked.");
  });
});

describe("alertEmail", () => {
  it("alerts only on new Act now findings", () => {
    const projects = [project("api-server", [mal("old"), kev("new"), fix("axios")])];
    const email = alertEmail({ projects, isNew: (_, finding) => finding.pkg.name === "new", checkedAt: "now" });
    expect(email?.subject).toBe("Quiet Deps: Act now: known exploited vulnerability in api-server.");
    expect(email?.kind === "alert" && email.cards.map((c) => c.name)).toEqual(["new"]);
    expect(alertEmail({ projects, isNew: () => false, checkedAt: "now" })).toBeUndefined();
  });
});

describe("noVerdictEmail and emailText", () => {
  it("names what failed and never sounds like an all-clear", () => {
    const email = noVerdictEmail({ failed: "osv", lastVerdictAt: "Mon 7 Dec, 07:00 UTC" });
    const text = emailText(email, { appUrl: "https://app", unsubscribeUrl: "https://app/u" });
    expect(email.subject).toBe("Quiet Deps: No verdict this week.");
    expect(text).toContain("We couldn't reach OSV.dev, so there is no verdict this week.");
    expect(text).toContain("Last full verdict: Mon 7 Dec, 07:00 UTC.");
    expect(text).not.toMatch(/fine this week/);
  });

  it("puts the exact command and the unsubscribe link in the plain text", () => {
    const email = weeklyEmail({ projects: [project("api-server", [fix("axios")])], notScanned: [{ name: "legacy", reason: "Unsupported lockfile (yarn.lock)" }], changed: [], checkedAt: "now" });
    const text = emailText(email, { appUrl: "https://app", unsubscribeUrl: "https://app/u" });
    expect(text).toContain("Fix this week: axios 1.0.0 -> 2.0.0 in api-server");
    expect(text).toContain("npm install axios@2.0.0");
    expect(text).toContain("Not scanned: legacy. Unsupported lockfile (yarn.lock)");
    expect(text).toContain("Unsubscribe: https://app/u");
  });
});

describe("emailHtml", () => {
  it("escapes advisory text, puts the status word first and links unsubscribe", () => {
    const evil = f("axios", { rule: 4, bucket: "fix-week", reason: "EPSS 21%", fixed: "2.0.0", summary: "<img src=x onerror=alert(1)>" });
    const html = emailHtml(weeklyEmail({ projects: [project("api-server", [evil])], notScanned: [], changed: [], checkedAt: "now" }), { appUrl: "https://app", unsubscribeUrl: "https://site/unsubscribe?token=t" });
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(html).toMatch(/Fix this week<\/strong>.*axios/);
    expect(html).toContain('href="https://site/unsubscribe?token=t"');
    expect(html).toContain('<meta name="color-scheme" content="light">');
  });
});
