// UI/UX eval: Emil Kowalski's design-engineering checklist (emil-design-eng skill) plus docs/ui.md.
// Static checks over src/index.css and the app's .tsx files, so the same code always gets the same score.
// The Dot Matrix loader (src/components/dotmatrix/) is third-party and not scored.
// Usage: node scripts/ui-eval.ts. Exits 1 if any check fails.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const css = read("src/index.css");
const tsxFiles = ["src/App.tsx", ...readdirSync(join(root, "src/components")).filter((f) => f.endsWith(".tsx")).map((f) => `src/components/${f}`)];
const tsx = Object.fromEntries(tsxFiles.map((f) => [f, read(f)]));
const allTsx = Object.values(tsx).join("\n");
const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
const motionCss = css.slice(0, css.indexOf("@media (prefers-reduced-motion: reduce)"));

/** The declarations of every rule whose selector list ends with `selector`, nested blocks dropped. */
function rules(selector: string): string[] {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return [...motionCss.matchAll(new RegExp(`(?:^|[}\\s;,])${escaped}\\s*\\{`, "gm"))].map((match) => {
    let depth = 1;
    let body = "";
    for (let i = match.index + match[0].length; i < motionCss.length && depth > 0; i++) {
      const c = motionCss[i];
      if (c === "{") depth++;
      else if (c === "}") depth--;
      else if (depth === 1) body += c;
    }
    return body;
  });
}
/** The rule for `selector` that sets a transition, else its first rule. */
const rule = (selector: string) => { const all = rules(selector); return all.find((b) => /transition/.test(b)) ?? all[0] ?? ""; };
const ms = (text: string) => Number(/(\d+)ms/.exec(text)?.[1] ?? NaN);
/** Duration a rule sets: transition-duration wins over the first ms in `transition`. */
const duration = (selector: string) => {
  const body = rule(selector);
  const own = /transition-duration:\s*(\d+)ms/.exec(body);
  return own ? Number(own[1]) : ms(/transition:[^;]*/.exec(body)?.[0] ?? "");
};
/** Every JSX opening tag that matches `pattern`, as text up to its closing `>`. */
const tags = (pattern: RegExp) => [...allTsx.matchAll(new RegExp(`<${pattern.source}[\\s>][\\s\\S]*?(?<!=)>`, "g"))].map((m) => m[0]);
const classNames = [...allTsx.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\}|\{button\(([^)]*)\)\})/g)].map((m) => m[1] ?? m[2] ?? m[3] ?? "");

type Check = { id: string; area: "Motion" | "Access" | "Spec"; weight: number; name: string; pass: () => boolean | string };

const checks: Check[] = [
  // Motion: emil-design-eng Review Checklist and docs/ui.md Motion table.
  { id: "M1", area: "Motion", weight: 6, name: "No `transition: all` or Tailwind `transition`/`transition-all`", pass: () => !/transition:\s*all/.test(css) && !classNames.some((c) => /(^|\s)transition(-all)?(\s|$)/.test(c)) },
  { id: "M2", area: "Motion", weight: 4, name: "No ease-in on UI motion", pass: () => !/ease-in(?!-out)/.test(css + allTsx) },
  { id: "M3", area: "Motion", weight: 3, name: "Nothing enters from scale(0)", pass: () => !/scale\(0(\.0+)?\)/.test(css + allTsx) },
  {
    id: "M4", area: "Motion", weight: 5, name: "UI durations are 300ms or less",
    pass: () => {
      const long = [...motionCss.matchAll(/(\d+)ms/g), ...allTsx.matchAll(/duration-(\d+)/g)].map((m) => Number(m[1])).filter((n) => n > 300);
      return long.length === 0 || `found ${long.join(", ")}ms`;
    },
  },
  { id: "M5a", area: "Motion", weight: 3, name: "Account menu closes faster than it opens", pass: () => duration(".menu-popup[data-ending-style]") < duration(".menu-popup") },
  { id: "M5b", area: "Motion", weight: 3, name: "Collapsible closes faster than it opens", pass: () => duration(".collapsible-panel[data-ending-style]") < duration(".collapsible-panel") },
  {
    id: "M5c", area: "Motion", weight: 3, name: "Chevron turns back faster than it opens (200ms open, 160ms close)",
    // The rule of the state being entered sets the duration: the open rule times the opening turn.
    pass: () => {
      const open = rule("[data-panel-open] .chevron");
      const opening = /transition-duration:\s*(\d+)ms/.test(open) ? duration("[data-panel-open] .chevron") : duration(".chevron");
      return duration(".chevron") < opening || `open ${opening}ms, close ${duration(".chevron")}ms`;
    },
  },
  { id: "M5d", area: "Motion", weight: 3, name: "Copy check fades out faster than it fades in", pass: () => ms(rule(".copy-icon > *")) < duration(".copy-icon[data-copied] .copy-icon-to") },
  { id: "M6", area: "Motion", weight: 4, name: "Popovers scale from their trigger (var(--transform-origin))", pass: () => /transform-origin:\s*var\(--transform-origin\)/.test(rule(".menu-popup")) },
  {
    id: "M7", area: "Motion", weight: 6, name: "Every pressable control gives press feedback (scale or :active background)",
    pass: () => {
      const bare = tags(/(?:button|Collapsible\.Trigger|Menu\.Trigger)/).filter((t) => !/press|active:|button\(/.test(t));
      return bare.length === 0 || `${bare.length} without: ${bare.map((t) => t.slice(0, 40)).join(" | ")}`;
    },
  },
  {
    id: "M8", area: "Motion", weight: 4, name: "Hover color changes ease in (150ms), not snap",
    pass: () => {
      const snap = classNames.filter((c) => /hover:/.test(c) && !/press|transition-colors|intent:/.test(c));
      return snap.length === 0 || `${snap.length} snap: ${snap.map((c) => c.slice(0, 50)).join(" | ")}`;
    },
  },
  {
    id: "M9", area: "Motion", weight: 6, name: "Every transform transition has a reduced-motion override",
    pass: () => {
      const moving = [...motionCss.matchAll(/(\.[a-z][\w-]*)[^{}]*\{[^{}]*transition:[^;]*transform/g)].map((m) => m[1] ?? "");
      const missing = [...new Set(moving)].filter((c) => !reduced.includes(c));
      return missing.length === 0 || `missing ${missing.join(", ")}`;
    },
  },
  {
    id: "M10", area: "Motion", weight: 3, name: "Stagger delays are short (80ms or less)",
    pass: () => [...css.matchAll(/transition-delay:\s*(\d+)ms/g)].every((m) => Number(m[1]) <= 80),
  },
  {
    id: "M11", area: "Motion", weight: 7, name: "Verdict entrance plays after a paste or a new scan, not on every Home load (docs/ui.md)",
    pass: () => {
      const verdict = tsx["src/components/verdict-view.tsx"] ?? "";
      const home = tsx["src/components/home.tsx"] ?? "";
      const app = tsx["src/App.tsx"] ?? "";
      const gatedCss = /\[data-enter\]/.test(motionCss) && !/(^|\s)\.verdict-enter\s*\{/m.test(motionCss);
      const gatedProp = /data-enter=\{/.test(verdict);
      const pasteEnters = /<VerdictView[^>]*\benter\b(?!=)|<VerdictView[^>]*enter=\{true\}/.test(app);
      const homeGated = /<VerdictView[^>]*enter=\{(?!true)[^}]+\}/.test(home);
      return (gatedCss && gatedProp && pasteEnters && homeGated) || `css ${gatedCss}, prop ${gatedProp}, paste ${pasteEnters}, home ${homeGated}`;
    },
  },
  { id: "M12", area: "Motion", weight: 3, name: "UI uses interruptible transitions, no @keyframes", pass: () => !/@keyframes/.test(css) },

  // Accessibility: emil-design-eng Accessibility and docs/ui.md Accessibility.
  { id: "A1", area: "Access", weight: 4, name: "Global :focus-visible ring, never animated", pass: () => /:focus-visible\s*\{[^}]*outline:\s*2px/.test(css) && !/transition[^;]*outline/.test(css) },
  {
    id: "A2", area: "Access", weight: 6, name: "Visually hidden inputs show focus on their visible label",
    pass: () => Object.values(tsx).every((src) => !/<input[^>]*sr-only/.test(src) || /focus-within:|has-\[:focus-visible\]:/.test(src)),
  },
  {
    id: "A3", area: "Access", weight: 3, name: "Controls are at least 32px tall (docs/ui.md sizes)",
    pass: () => {
      const small = tags(/(?:button|Collapsible\.Trigger|Menu\.Trigger)/).flatMap((t) => [...t.matchAll(/\b(?:h|size)-(\d+)\b/g)].map((m) => Number(m[1]))).filter((n) => n < 8);
      return small.length === 0 || `heights ${small.join(", ")}`;
    },
  },
  {
    id: "A4", area: "Access", weight: 5, name: "Every page has one persistent aria-live region",
    pass: () => {
      const pages = ["src/App.tsx", "src/components/home.tsx", "src/components/connect.tsx"];
      const without = pages.filter((p) => (tsx[p]?.match(/aria-live="polite" className="sr-only"/g) ?? []).length !== 1);
      return without.length === 0 || `missing in ${without.join(", ")}`;
    },
  },
  { id: "A5", area: "Access", weight: 2, name: "Loader has a visible text label", pass: () => /<LoaderLine text=/.test(allTsx) && /CHECKING\}<\/span>/.test(tsx["src/App.tsx"] ?? "") },
  { id: "A6", area: "Access", weight: 4, name: "Status is an icon, a word and a color", pass: () => /Icon, text, soft/.test(tsx["src/components/primitives.tsx"] ?? "") && /\{label\}/.test(tsx["src/components/primitives.tsx"] ?? "") },
  {
    id: "A7", area: "Access", weight: 2, name: "Icons are static (trigger=\"none\")",
    pass: () => tags(/(?:TriangleAlert|Clock|Eye|CircleCheck|Copy|ChevronRight)/).every((t) => /trigger="none"/.test(t)),
  },
  { id: "A8", area: "Access", weight: 2, name: "Images have alt text", pass: () => tags(/img/).every((t) => /\balt=/.test(t)) },

  // docs/ui.md conformance.
  { id: "S1", area: "Spec", weight: 3, name: "\"Install on GitHub\" shows the GitHub mark (Components table)", pass: () => /<GitHubMark \/>\s*Install on GitHub/.test(tsx["src/components/connect.tsx"] ?? "") },
  { id: "S2", area: "Spec", weight: 3, name: "Landing hero is 44/48, and 32/38 only below 480px (Type)", pass: () => /max-\[480px\]:text-\[32px\][^"]*text-hero|text-hero[^"]*max-\[480px\]:text-\[32px\]/.test(tsx["src/App.tsx"] ?? "") },
  {
    id: "S3", area: "Spec", weight: 3, name: "No UI libraries outside the Libraries table",
    pass: () => {
      const ui = ["@base-ui/react", "class-variance-authority", "clsx", "kubai-icons-react", "@fontsource-variable/geist", "@fontsource-variable/geist-mono"];
      const deps = Object.keys(JSON.parse(read("package.json")).dependencies as Record<string, string>);
      const engine = ["@clerk/react", "@convex-dev/resend", "@renovatebot/pep440", "convex", "react", "react-dom", "semver", "smol-toml", "yaml"];
      const extra = deps.filter((d) => !ui.includes(d) && !engine.includes(d));
      return extra.length === 0 || `extra ${extra.join(", ")}`;
    },
  },
];

const total = checks.reduce((n, c) => n + c.weight, 0);
if (total !== 100) throw new Error(`Weights add to ${total}, not 100`);

let score = 0;
console.log("| ID | Area | Weight | Result | Check |\n|---|---|---|---|---|");
for (const c of checks) {
  const result = c.pass();
  const ok = result === true;
  if (ok) score += c.weight;
  console.log(`| ${c.id} | ${c.area} | ${c.weight} | ${ok ? "pass" : `**fail**${typeof result === "string" ? `: ${result}` : ""}`} | ${c.name} |`);
}
console.log(`\nUI/UX score: ${score}/100`);
process.exitCode = score === total ? 0 : 1;
