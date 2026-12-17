import { Collapsible } from "@base-ui/react/collapsible";
import { ChevronRight } from "kubai-icons-react/line";
import { type ReactNode, useState } from "react";
import { type NotScanned, type ProjectVerdict, projectsHeadline } from "../core/email.ts";
import type { Finding } from "../core/findings.ts";
import { EPSS_THRESHOLD } from "../core/rules.ts";
import { type ActionItem, advisoryId, epssMetric, splitHeadline, formatDate, groupRows, maxEpss, type PackageRow, plural, type Row, type Verdict, viaLine } from "../core/verdict.ts";
import { CommandBlock, StatusBadge } from "./primitives.tsx";

export type Proof = {
  filename: string;
  sha256: string;
  packages: number;
  checkedAt: string;
  kevRefreshedAt: number;
};

type Announce = (message: string) => void;
type Item = ActionItem & { project?: string };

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

const MAX_CARDS = 3;

export function VerdictView({ view, footer, announce }: { view: View; footer: ReactNode; announce: Announce }) {
  const { actions, watching, fine } = view;
  const [lead, rest] = splitHeadline(view.headline);
  // Every act-now item is a full card; fix-week items fill the cards up to 3 in total.
  const actNow = actions.filter((a) => a.bucket === "act-now");
  const fixWeek = actions.filter((a) => a.bucket === "fix-week");
  const cards = [...actNow, ...fixWeek.slice(0, Math.max(0, MAX_CARDS - actNow.length))];
  const more = fixWeek.slice(cards.length - actNow.length);

  return (
    <section className="verdict-enter space-y-10" aria-labelledby="verdict-headline">
      <div className="space-y-2">
        <h2 id="verdict-headline" className="text-headline max-[480px]:text-[26px] max-[480px]:leading-8">
          {lead}
        </h2>
        {rest && <p className="text-lead text-muted">{rest}</p>}
      </div>

      {cards.length > 0 && (
        <div className="space-y-3">
          {cards.map((item) => <FindingCard key={itemKey(item)} item={item} announce={announce} />)}
          {more.length > 0 && (
            <Group title={`and ${more.length} more`}>
              <div className="divide-y divide-border">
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
              </div>
            </Group>
          )}
        </div>
      )}

      {watching.length > 0 && (
        <Section title="Watching" why="No fix is out yet, or the risk isn't scored yet. We check every week and tell you when that changes.">
          <div className="px-5">
            <PackageList rows={watching} metric={(fs) => [...new Set(fs.map((f) => f.reason.replace(/\.$/, "")))].join(" · ")} muteMetric />
          </div>
        </Section>
      )}

      {(fine.dev.length > 0 || fine.lowLikelihood.length > 0) && (
        <Section title="Fine, and why" why="These packages have advisories, but none needs your time this week.">
          {fine.dev.length > 0 && <FineGroup title="Dev-only. Not shipped." why="Used only to build and test, so they never reach your users." rows={fine.dev} />}
          {fine.lowLikelihood.length > 0 && (
            <FineGroup
              title="Low exploit likelihood."
              why={`Shipped, but each has under a ${EPSS_THRESHOLD * 100}% chance of being exploited in the next 30 days (EPSS), and none is on the known-exploited list.`}
              rows={fine.lowLikelihood}
              metric={epssMetric}
              byEpss
            />
          )}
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
    <article className="card-enter space-y-4 rounded-card bg-surface p-5">
      {item.project && <h3 className="font-mono text-body font-medium">{item.project}</h3>}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <StatusBadge bucket={item.bucket} />
        <PackageLine item={item} />
      </div>
      <div className="space-y-3">
        {item.findings.map((f) => (
          <div key={f.osvId} className="space-y-1">
            {f.summary && <p className="text-body">{f.summary}</p>}
            <p className="flex flex-wrap gap-x-3 text-meta">
              <span>{f.reason.replace(/\.$/, "")}</span>
              <span className="font-mono text-muted">{f.osvId}</span>
            </p>
          </div>
        ))}
        <p className="text-meta text-muted">{viaLine(item.pkg)}. {item.pkg.scope === "prod" ? "Shipped." : "Dev-only."}</p>
      </div>
      <CommandBlock fix={item.fix} announce={announce} />
    </article>
  );
}

function Section({ title, why, children }: { title: string; why: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <div className="space-y-1">
        <h3 className="text-section">{title}</h3>
        <p className="text-body text-muted">{why}</p>
      </div>
      <div className="divide-y divide-border rounded-card bg-surface">{children}</div>
    </section>
  );
}

function Group({ title, count, children }: { title: string; count?: string; children: ReactNode }) {
  return (
    <Collapsible.Root>
      <Collapsible.Trigger className="flex h-11 w-full items-center gap-2 rounded-control px-5 text-left text-body hover:bg-surface-2 active:bg-border">
        <ChevronRight size={16} trigger="none" aria-hidden="true" className="chevron text-muted" />
        {title}
        {count && <span className="text-muted">{count}</span>}
      </Collapsible.Trigger>
      <Collapsible.Panel className="collapsible-panel">
        <div className="pr-5 pb-3 pl-5 sm:pl-11">{children}</div>
      </Collapsible.Panel>
    </Collapsible.Root>
  );
}

const ADVISORIES_SHOWN = 3;

/** Rows shown per project before "Show N more". A list one row longer than this shows whole. */
const ROWS_SHOWN = 5;

function PackageList({ rows, metric, byEpss = false, muteMetric = false }: { rows: Row[]; metric?: (findings: Finding[]) => string; byEpss?: boolean; muteMetric?: boolean }) {
  return (
    <div className="space-y-6 py-2">
      {groupRows(rows).map(({ project, packages }) => (
        <ProjectPackages
          key={project ?? ""}
          project={project}
          packages={byEpss ? [...packages].sort((a, b) => maxEpss(b.findings) - maxEpss(a.findings)) : packages}
          {...(metric ? { metric } : {})}
          muteMetric={muteMetric}
        />
      ))}
    </div>
  );
}

function ProjectPackages({ project, packages, metric, muteMetric }: { project: string | undefined; packages: PackageRow[]; metric?: (findings: Finding[]) => string; muteMetric: boolean }) {
  const [open, setOpen] = useState(false);
  const capped = packages.length > ROWS_SHOWN + 1;
  const shown = capped && !open ? packages.slice(0, ROWS_SHOWN) : packages;
  return (
    <section>
      {project && (
        <h4 className="flex items-baseline justify-between gap-4 pb-1">
          <span className="font-mono text-body font-medium">{project}</span>
          <span className="text-meta text-muted tabular-nums">{plural(packages.length, "package")}</span>
        </h4>
      )}
      <ul className="divide-y divide-border">
        {shown.map(({ key, pkg, findings }) => {
          const ids = [...new Set(findings.map(advisoryId))];
          const first = ids.slice(0, ADVISORIES_SHOWN);
          return (
            <li key={key} className="space-y-1 py-3">
              <div className="flex items-baseline justify-between gap-4">
                <span className="min-w-0 truncate font-mono text-body">
                  {pkg.name}
                  <span className="ml-2 text-muted">{pkg.version}</span>
                </span>
                {metric && <span className={`flex-none text-meta tabular-nums ${muteMetric ? "text-muted" : ""}`}>{metric(findings)}</span>}
              </div>
              <p className="flex flex-wrap gap-x-3 font-mono text-meta text-muted">
                {first.map((id) => <span key={id} className="whitespace-nowrap">{id}</span>)}
                {ids.length > first.length && <span className="whitespace-nowrap">+{ids.length - first.length} more</span>}
              </p>
            </li>
          );
        })}
      </ul>
      {capped && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="-mx-2 flex h-8 w-[calc(100%+16px)] items-center gap-1.5 rounded-control px-2 text-left text-meta font-medium hover:bg-surface-2 active:bg-border"
        >
          {open ? "Show fewer" : `Show ${packages.length - ROWS_SHOWN} more`}
          <ChevronRight size={14} trigger="none" aria-hidden="true" className="chevron more-chevron text-muted" />
        </button>
      )}
    </section>
  );
}

function FineGroup({ title, why, rows, metric, byEpss }: { title: string; why: string; rows: Row[]; metric?: (findings: Finding[]) => string; byEpss?: boolean }) {
  const packages = new Set(rows.map(({ project, finding }) => `${project ?? ""} ${finding.pkg.name}@${finding.pkg.version}`)).size;
  return (
    <Group title={title} count={plural(packages, "package")}>
      <p className="pt-1 pb-2 text-meta text-muted">{why}</p>
      <PackageList rows={rows} {...(metric ? { metric } : {})} {...(byEpss ? { byEpss } : {})} />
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
