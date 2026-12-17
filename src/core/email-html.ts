import type { Fix } from "./commands.ts";
import { type Email, type EmailCard, type EmailGroup, type EmailRow, FINE_WHY } from "./email.ts";
import { ADVISORIES_SHOWN, plural, splitHeadline } from "./verdict.ts";

/** Light tokens as hex: email clients drop CSS variables and oklch() (docs/ui.md, Email). */
const C = {
  bg: "#fbfaf8", surface: "#ffffff", surface2: "#f5f3f1", border: "#e3e1df", text: "#211f1c", muted: "#66635f", accent: "#0f6355",
  "act-now": "#b02b44", "fix-week": "#8d543e", watching: "#4d606c", fine: "#376a56",
} as const;
const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";
const STATUS = { "act-now": "Act now", "fix-week": "Fix this week" } as const;

/** Advisory text comes from OSV, so every string is escaped. */
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const p = (text: string, style = "") => `<p style="margin:0 0 8px;font-size:14px;line-height:20px;color:${C.text};${style}">${text}</p>`;
const meta = (text: string) => p(text, `font-size:12px;line-height:18px;color:${C.muted};`);
const code = (text: string) => `<pre style="margin:0 0 8px;padding:10px 12px;background:${C.surface2};border-radius:6px;font-family:${MONO};font-size:13px;line-height:18px;color:${C.text};white-space:pre-wrap;word-break:break-word;">${esc(text)}</pre>`;
/** Section heading and its one sentence, as in the app. */
const h = ({ title, why, count, size = 17 }: { title: string; why?: string; count?: number; size?: 17 | 15 }) =>
  `<p style="margin:${size === 17 ? 32 : 20}px 0 2px;font-size:${size}px;line-height:24px;font-weight:600;color:${C.text};">${esc(title)}${count === undefined ? "" : ` <span style="font-weight:400;color:${C.muted};">${plural(count, "package")}</span>`}</p>`
  + (why ? meta(esc(why)) : "");
/** An ID never breaks across lines. */
const ids = (list: string[]) =>
  [...list.slice(0, ADVISORIES_SHOWN), ...(list.length > ADVISORIES_SHOWN ? [`+${list.length - ADVISORIES_SHOWN} more`] : [])]
    .map((id) => `<span style="white-space:nowrap;">${esc(id)}</span>`).join(" &nbsp; ");

function fixHtml(fix: Fix): string {
  if (fix.kind === "advice") return p(esc(fix.text));
  if (fix.kind === "edit") return meta(`Add to ${esc(fix.file)}:`) + code(fix.snippet);
  return code(fix.command) + (fix.fallback ? meta(`If it stays on the old version, add to ${esc(fix.fallback.file)}:`) + code(fix.fallback.snippet) : "");
}

/** The FindingCard as a table: a plain surface with a neutral border. The status word comes first, so status never depends on color. */
const card = (c: EmailCard) => `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 12px;background:${C.surface};border:1px solid ${C.border};border-radius:8px;">
  <tr><td style="padding:16px 18px;">
    ${p(`<strong style="color:${C[c.bucket]};">${STATUS[c.bucket]}</strong>&nbsp; <span style="font-family:${MONO};">${esc(c.name)} <span style="color:${C.muted};">${esc(c.version)}</span>${c.fixed ? ` → ${esc(c.fixed)}` : ""}</span> in ${esc(c.project)}`)}
    ${c.advisories.map((a) => (a.summary ? p(esc(a.summary), "margin:0 0 2px;") : "") + p(`${esc(a.reason)} &nbsp; <span style="font-family:${MONO};color:${C.muted};">${esc(a.osvId)}</span>`, "font-size:12px;line-height:18px;")).join("")}
    ${meta(esc(c.via))}
    ${fixHtml(c.fix)}
  </td></tr>
</table>`;

const row = (r: EmailRow) =>
  `<tr><td style="padding:8px 0;border-top:1px solid ${C.border};font-size:13px;line-height:18px;color:${C.text};"><span style="font-family:${MONO};">${esc(r.name)}@${esc(r.version)}</span> <span style="color:${C.muted};">${esc(r.project)} · <span style="font-family:${MONO};">${esc(r.osvId)}</span> · ${esc(r.note)}</span></td></tr>`;
/** Watching or a Fine group: project names, then one two-line row per package. */
function groupHtml(g: EmailGroup, appUrl: string, size: 17 | 15): string {
  const pkg = (pk: EmailGroup["projects"][number]["packages"][number]) => `<tr>
    <td style="padding:10px 0;border-top:1px solid ${C.border};font-size:14px;line-height:20px;color:${C.text};"><span style="font-family:${MONO};">${esc(pk.name)} <span style="color:${C.muted};">${esc(pk.version)}</span></span><br><span style="font-family:${MONO};font-size:12px;line-height:18px;color:${C.muted};">${ids(pk.ids)}</span></td>
    <td align="right" valign="top" style="padding:10px 0 10px 12px;border-top:1px solid ${C.border};font-size:12px;line-height:20px;color:${C.muted};white-space:nowrap;">${esc(pk.note)}</td>
  </tr>`;
  return h({ title: g.title, why: g.why, count: g.count, size })
    + g.projects.map(({ project, packages }) => `<p style="margin:16px 0 4px;font-family:${MONO};font-size:14px;line-height:20px;font-weight:600;color:${C.text};">${esc(project)}</p>`
      + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${packages.map(pkg).join("")}</table>`).join("")
    + (g.more > 0 ? meta(`And ${plural(g.more, "more package")} in ${link(`${appUrl}/app`, "Quiet Deps")}.`) : "");
}
const rows = (list: EmailRow[]) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${list.map(row).join("")}</table>`;
const link = (href: string, text: string) => `<a href="${esc(href)}" style="color:${C.accent};">${text}</a>`;

/** The HTML part: one 560px column, no images, no web fonts, no tracking (docs/ui.md, Email). */
export function emailHtml(email: Email, { appUrl, unsubscribeUrl }: { appUrl: string; unsubscribeUrl: string }): string {
  const [lead, rest] = splitHeadline(email.headline);
  let body = `<h1 style="margin:0 0 ${rest ? 4 : 20}px;font-size:22px;line-height:28px;font-weight:600;color:${C.text};">${esc(lead)}</h1>`
    + (rest ? p(esc(rest), `margin:0 0 20px;font-size:16px;line-height:24px;color:${C.muted};`) : "");
  if (email.kind === "no_verdict") {
    body += p(esc(email.reason)) + (email.lastVerdictAt ? p(`Last full verdict: ${esc(email.lastVerdictAt)}.`) : "") + p("We'll try again tomorrow.");
  } else {
    body += email.cards.map(card).join("");
    if (email.kind === "weekly") {
      if (email.moreToFix > 0) body += p(`And ${email.moreToFix} more, ${link(`${appUrl}/app`, "see them in Quiet Deps")}.`);
      for (const g of email.watching) body += groupHtml(g, appUrl, 17);
      if (email.fine.length > 0) body += h({ title: "Fine, and why", why: FINE_WHY });
      for (const g of email.fine) body += groupHtml(g, appUrl, 15);
      if (email.changed.length > 0) body += h({ title: "Changed since last week" }) + rows(email.changed);
    }
    body += `<div style="margin-top:24px;padding-top:16px;border-top:1px solid ${C.border};">`
      + meta(`Checked ${esc(email.proof.checkedAt)}.`)
      + email.proof.projects.map((pr) => meta(`${esc(pr.name)}: <span style="font-family:${MONO};">${esc(pr.lockfile)} · ${pr.packages} packages · ${esc(pr.blobSha.slice(0, 7))}</span>`)).join("")
      + email.proof.notScanned.map((n) => meta(`Not scanned: ${esc(n.name)}. ${esc(n.reason)}`)).join("")
      + "</div>";
  }
  body += `<div style="margin-top:24px;padding-top:16px;border-top:1px solid ${C.border};">`
    + meta("We read only lockfiles and store only package lists. Probably fine means no known exploit pressure, not proven safe. Advisory data from OSV.dev, including the GitHub Advisory Database and PyPA (CC-BY 4.0).")
    + meta(`${link(`${appUrl}/app`, "Change email settings")} · ${link(unsubscribeUrl, "Unsubscribe")}`)
    + "</div>";

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(email.subject)}</title></head>
<body style="margin:0;padding:0;background:${C.bg};font-family:${SANS};">
<div style="display:none;max-height:0;overflow:hidden;">${esc(email.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg};"><tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;"><tr><td style="font-family:${SANS};">${body}</td></tr></table>
</td></tr></table></body></html>`;
}
