// Preview the emails for real lockfiles, checked live: `pnpm emails <lockfile>... [--out <dir>]`.
// Writes the weekly digest, the Act now alert (when there is one) and a no-verdict email as .html and .txt.
// Sends nothing.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { checkLockfile } from "../src/core/check.ts";
import { alertEmail, type Email, emailText, type NotScanned, noVerdictEmail, type ProjectVerdict, weeklyEmail } from "../src/core/email.ts";
import { emailHtml } from "../src/core/email-html.ts";
import { KEV_URL, parseKev } from "../src/core/sources.ts";
import { formatDate, summarize } from "../src/core/verdict.ts";

const { positionals: files, values } = parseArgs({ allowPositionals: true, options: { out: { type: "string", default: "emails-preview" } } });
if (files.length === 0) {
  console.error("Usage: pnpm emails <lockfile>... [--out <dir>]");
  process.exit(1);
}

const kev = parseKev(await (await fetch(KEV_URL)).json());
const kevLookup = async (cves: string[]) => new Set(cves.filter((c) => kev.cves.has(c)));
const projects: ProjectVerdict[] = [];
const notScanned: NotScanned[] = [];
let checkedAt = new Date().toISOString();

for (const file of files) {
  const text = readFileSync(file, "utf8");
  const name = `${basename(dirname(file))}/${basename(file)}`;
  const result = await checkLockfile({ text, filename: basename(file), fetch, kevLookup });
  if (result.kind !== "ok") {
    notScanned.push({ name, reason: result.kind === "unsupported" ? result.reason : "Not a supported lockfile." });
    continue;
  }
  checkedAt = result.checkedAt;
  // The Git blob SHA, as GitHub reports it for the file.
  const blobSha = createHash("sha1").update(`blob ${Buffer.byteLength(text)}\0`).update(text).digest("hex");
  projects.push({ name, lockfile: basename(file), blobSha, packages: result.packages.length, verdict: summarize({ manager: result.manager, findings: result.findings }) });
}

const shownAt = formatDate(checkedAt); // convex/scan.ts formats dates the same way
const urls = { appUrl: "http://localhost:5173/app", unsubscribeUrl: "http://localhost:5173/unsubscribe-preview" };
const emails: [string, Email | undefined][] = [
  ["weekly", weeklyEmail({ projects, notScanned, changed: [], checkedAt: shownAt })],
  ["alert", alertEmail({ projects, isNew: () => true, checkedAt: shownAt })],
  ["no-verdict", noVerdictEmail({ failed: "osv", lastVerdictAt: shownAt })],
];

mkdirSync(values.out, { recursive: true });
for (const [kind, email] of emails) {
  if (!email) {
    console.log(`${kind}: none (no Act now items in these lockfiles)`);
    continue;
  }
  writeFileSync(join(values.out, `${kind}.html`), emailHtml(email, urls));
  writeFileSync(join(values.out, `${kind}.txt`), emailText(email, urls));
  console.log(`${kind}: ${email.subject} -> ${join(values.out, `${kind}.html`)}`);
}
