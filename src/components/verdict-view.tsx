import { Collapsible } from "@base-ui/react/collapsible";
import { ChevronRight } from "kubai-icons-react/line";
import type { ReactNode } from "react";
import { type NotScanned, type ProjectVerdict, projectsHeadline } from "../core/email.ts";
import type { Finding } from "../core/findings.ts";
import { type ActionItem, formatDate, plural, type Verdict, viaLine } from "../core/verdict.ts";
import { CommandBlock, StatusBadge, statusRule } from "./primitives.tsx";

export type Proof = {
  filename: string;
  sha256: string;
  packages: number;
  checkedAt: string;
  kevRefreshedAt: number;
};

type Announce = (message: string) => void;
type Item = ActionItem & { project?: string };
type Row = { project?: string; finding: Finding };

/** What the verdict shows: one pasted lockfile, or every project of a user (with project names). */
export type View = { headline: string; actions: Item[]; watching: Row[]; fine: { dev: Row[]; lowLikelihood: Row[] } };

const rows = (findings: Finding[], project?: string): Row[] => findings.map((finding) => (project ? { project, finding } : { finding }));

export const pasteView = (v: Verdict): View => ({
  headline: v.headline,
  actions: v.actions,
  watching: rows(v.watching),
  fine: { dev: rows(v.fine.dev), lowLikelihood: rows(v.fine.lowLikelihood) },
});

/** Same headline and card order as the weekly email: Act now items first, then Fix this week. */
export function projectsView(projects: ProjectVerdict[], notScanned: NotScanned[]): View {
  const actions = projects.flatMap((p) => p.verdict.actions.map((a) => ({ ...a, project: p.name })));
  return {
    headline: projectsHeadline({ projects, notScanned: notScanned.length }),
    actions: [...actions.filter((a) => a.bucket === "act-now"), ...actions.filter((a) => a.bucket === "fix-week")],
    watching: projects.flatMap((p) => rows(p.verdict.watching, p.name)),
    fine: {
      dev: projects.flatMap((p) => rows(p.verdict.fine.dev, p.name)),
      lowLikelihood: projects.flatMap((p) => rows(p.verdict.fine.lowLikelihood, p.name)),
    },
  };
}

const itemKey = (item: Item) => `${item.project ?? ""} ${item.pkg.purl}`;
const rowKey = ({ project, finding }: Row) => `${project ?? ""} ${finding.pkg.purl} ${finding.osvId}`;

const MAX_CARDS = 3;

export function VerdictView({ view, footer, announce }: { view: View; footer: ReactNode; announce: Announce }) {
  const { actions, watching, fine } = view;
  // Every act-now item is a full card; fix-week items fill the cards up to 3 in total.
  const actNow = actions.filter((a) => a.bucket === "act-now");
  const fixWeek = actions.filter((a) => a.bucket === "fix-week");
  const cards = [...actNow, ...fixWeek.slice(0, Math.max(0, MAX_CARDS - actNow.length))];
  const more = fixWeek.slice(cards.length - actNow.length);

  return (
    <section className="verdict-enter space-y-10" aria-labelledby="verdict-headline">
      <h2 id="verdict-headline" className="text-headline max-[480px]:text-[26px] max-[480px]:leading-8">
        {view.headline}
      </h2>

      {cards.length > 0 && (
        <div className="space-y-3">
          {cards.map((item) => <FindingCard key={itemKey(item)} item={item} announce={announce} />)}
          {more.length > 0 && (
            <Group title={`and ${more.length} more`}>
              {more.map((item) => (
                <div key={itemKey(item)} className="space-y-2 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge bucket={item.bucket} />
                    <PackageLine item={item} />
                    {item.project && <span className="text-meta text-muted">{item.project}</span>}
                  </div>
                  <CommandBlock fix={item.fix} announce={announce} />
                </div>
              ))}
            </Group>
          )}
        </div>
      )}

      {watching.length > 0 && (
        <Section title="Watching">
          {watching.map((row) => (
            <RowLine key={rowKey(row)}>
              <StatusBadge bucket="watching" />
              <span className="font-mono text-meta">{row.finding.pkg.name}@{row.finding.pkg.version}</span>
              {row.project && <span className="text-meta text-muted">{row.project}</span>}
              <span className="text-meta text-muted">{row.finding.reason}</span>
            </RowLine>
          ))}
        </Section>
      )}

      {(fine.dev.length > 0 || fine.lowLikelihood.length > 0) && (
        <Section title="Fine, and why">
          {fine.dev.length > 0 && <FineGroup title="Dev-only. Not shipped." rows={fine.dev} />}
          {fine.lowLikelihood.length > 0 && <FineGroup title="Low exploit likelihood." rows={fine.lowLikelihood} showReason />}
        </Section>
      )}

      {footer}
    </section>
  );
}

function PackageLine({ item }: { item: ActionItem }) {
  return (
    <span className="font-mono text-body">
      {item.pkg.name} <span className="text-muted">{item.pkg.version}</span>
      {item.fixed && <> → {item.fixed}</>}
    </span>
  );
}

function FindingCard({ item, announce }: { item: Item; announce: Announce }) {
  return (
    <article className={`card-enter space-y-4 rounded-card border border-l-[3px] border-border bg-surface p-5 ${statusRule(item.bucket)}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <StatusBadge bucket={item.bucket} />
        <PackageLine item={item} />
      </div>
      <div className="space-y-1">
        {item.findings.map((f) => (
          <p key={f.osvId} className="text-body">
            {f.reason} <span className="text-meta text-muted">{f.summary ? `${f.summary} · ` : ""}<span className="font-mono">{f.osvId}</span></span>
          </p>
        ))}
        <p className="text-meta text-muted">
          {item.project && <>In <span className="font-mono">{item.project}</span>. </>}
          {viaLine(item.pkg)}. {item.pkg.scope === "prod" ? "Shipped." : "Dev-only."}
        </p>
      </div>
      <CommandBlock fix={item.fix} announce={announce} />
    </article>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="text-meta font-medium tracking-normal text-muted uppercase">{title}</h3>
      <div className="divide-y divide-border rounded-card border border-border bg-surface">{children}</div>
    </section>
  );
}

const RowLine = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">{children}</div>;

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Collapsible.Root>
      <Collapsible.Trigger className="flex h-11 w-full items-center gap-2 rounded-control px-4 text-left text-body hover:bg-surface-2 active:bg-border">
        <ChevronRight size={16} trigger="none" aria-hidden="true" className="chevron text-muted" />
        {title}
      </Collapsible.Trigger>
      <Collapsible.Panel className="collapsible-panel">
        <div className="divide-y divide-border px-4">{children}</div>
      </Collapsible.Panel>
    </Collapsible.Root>
  );
}

function FineGroup({ title, rows, showReason = false }: { title: string; rows: Row[]; showReason?: boolean }) {
  return (
    <Group title={`${title} ${plural(rows.length, "finding")}`}>
      {rows.map((row) => (
        <div key={rowKey(row)} className="flex flex-wrap items-baseline gap-x-3 py-2.5">
          <span className="font-mono text-meta">{row.finding.pkg.name}@{row.finding.pkg.version}</span>
          {row.project && <span className="text-meta text-muted">{row.project}</span>}
          <span className="font-mono text-meta text-muted">{row.finding.osvId}</span>
          {showReason && <span className="text-meta text-muted">{row.finding.reason}</span>}
        </div>
      ))}
    </Group>
  );
}

const CREDITS = "Probably fine means no known exploit pressure, not proven safe. Advisory data from OSV.dev, including the GitHub Advisory Database and PyPA (CC-BY 4.0).";

function Footer({ rows, notes }: { rows: [string, ReactNode][]; notes?: ReactNode }) {
  return (
    <footer className="space-y-3 border-t border-border pt-6 text-meta">
      <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1.5">
        {rows.map(([label, value], i) => (
          <div key={`${label}-${i}`} className="contents">
            <dt className="text-muted">{label}</dt>
            <dd className="min-w-0 font-mono">{value}</dd>
          </div>
        ))}
      </dl>
      {notes}
      <p className="text-muted">{CREDITS}</p>
    </footer>
  );
}

const sourceRows = (checkedAt: string, kevRefreshedAt: number): [string, ReactNode][] => [
  ["OSV.dev", formatDate(checkedAt)],
  ["CISA KEV", `refreshed ${formatDate(kevRefreshedAt)}`],
  ["EPSS", formatDate(checkedAt)],
];

export function PasteProof({ proof }: { proof: Proof }) {
  return (
    <Footer
      rows={[
        ["File", proof.filename],
        ["SHA-256", (
          <>
            <span className="break-all">{proof.sha256}</span>
            <span className="block font-sans text-muted">SHA-256 of the file you pasted. Check it with <code className="font-mono">shasum -a 256 &lt;file&gt;</code>.</span>
          </>
        )],
        ["Packages", String(proof.packages)],
        ...sourceRows(proof.checkedAt, proof.kevRefreshedAt),
      ]}
    />
  );
}

export function ProjectsProof({ projects, notScanned, checkedAt, kevRefreshedAt }: { projects: ProjectVerdict[]; notScanned: NotScanned[]; checkedAt: string; kevRefreshedAt: number }) {
  return (
    <Footer
      rows={[
        ...projects.map((p): [string, ReactNode] => [p.name, (
          <>
            {p.lockfile} · {plural(p.packages, "package")}
            <span className="block break-all text-muted">{p.blobSha}</span>
          </>
        )]),
        ...sourceRows(checkedAt, kevRefreshedAt),
      ]}
      notes={
        <>
          <p className="text-muted">Each hash is the Git blob SHA of the lockfile at the scanned commit.</p>
          {notScanned.map((n) => (
            <p key={n.name}>
              <span className="font-mono">{n.name}</span> <span className="text-muted">not scanned. {n.reason}</span>
            </p>
          ))}
        </>
      }
    />
  );
}
