import { Collapsible } from "@base-ui/react/collapsible";
import { ChevronRight } from "kubai-icons-react/line";
import type { ReactNode } from "react";
import type { Finding } from "../core/findings.ts";
import type { ActionItem, Verdict } from "../core/verdict.ts";
import { CommandBlock, StatusBadge, statusRule } from "./primitives.tsx";

export type Proof = {
  filename: string;
  sha256: string;
  packages: number;
  checkedAt: string;
  kevRefreshedAt: number;
};

type Announce = (message: string) => void;

const MAX_CARDS = 3;

/** "Mon 14 Dec, 09:00 UTC". Dates are absolute, never "3 days ago". */
export const formatDate = (value: string | number) =>
  `${new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" }).format(new Date(value))} UTC`;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function VerdictView({ verdict, proof, announce }: { verdict: Verdict; proof: Proof; announce: Announce }) {
  const { actions, watching, fine } = verdict;
  // Every act-now item is a full card; fix-week items fill the cards up to 3 in total.
  const actNow = actions.filter((a) => a.bucket === "act-now");
  const fixWeek = actions.filter((a) => a.bucket === "fix-week");
  const cards = [...actNow, ...fixWeek.slice(0, Math.max(0, MAX_CARDS - actNow.length))];
  const more = fixWeek.slice(cards.length - actNow.length);

  return (
    <section className="verdict-enter space-y-10" aria-labelledby="verdict-headline">
      <h2 id="verdict-headline" className="text-headline max-[480px]:text-[26px] max-[480px]:leading-8">
        {verdict.headline}
      </h2>

      {cards.length > 0 && (
        <div className="space-y-3">
          {cards.map((item) => <FindingCard key={item.pkg.purl} item={item} announce={announce} />)}
          {more.length > 0 && (
            <Group title={`and ${more.length} more`}>
              {more.map((item) => (
                <div key={item.pkg.purl} className="space-y-2 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge bucket={item.bucket} />
                    <PackageLine item={item} />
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
          {watching.map((f) => (
            <Row key={`${f.pkg.purl}-${f.osvId}`}>
              <StatusBadge bucket="watching" />
              <span className="font-mono text-meta">{f.pkg.name}@{f.pkg.version}</span>
              <span className="text-meta text-muted">{f.reason}</span>
            </Row>
          ))}
        </Section>
      )}

      {(fine.dev.length > 0 || fine.lowLikelihood.length > 0) && (
        <Section title="Fine, and why">
          {fine.dev.length > 0 && <FineGroup title="Dev-only. Not shipped." findings={fine.dev} />}
          {fine.lowLikelihood.length > 0 && <FineGroup title="Low exploit likelihood." findings={fine.lowLikelihood} showReason />}
        </Section>
      )}

      <ProofFooter proof={proof} />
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

function FindingCard({ item, announce }: { item: ActionItem; announce: Announce }) {
  const via = item.pkg.direct ? "Direct dependency" : `Comes in through ${[...new Set(item.pkg.parents.map((p) => p.name))].join(", ") || "another package"}`;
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
        <p className="text-meta text-muted">{via}. {item.pkg.scope === "prod" ? "Shipped." : "Dev-only."}</p>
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

const Row = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">{children}</div>;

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

function FineGroup({ title, findings, showReason = false }: { title: string; findings: Finding[]; showReason?: boolean }) {
  return (
    <Group title={`${title} ${plural(findings.length, "finding")}`}>
      {findings.map((f) => (
        <div key={`${f.pkg.purl}-${f.osvId}`} className="flex flex-wrap items-baseline gap-x-3 py-2.5">
          <span className="font-mono text-meta">{f.pkg.name}@{f.pkg.version}</span>
          <span className="font-mono text-meta text-muted">{f.osvId}</span>
          {showReason && <span className="text-meta text-muted">{f.reason}</span>}
        </div>
      ))}
    </Group>
  );
}

function ProofFooter({ proof }: { proof: Proof }) {
  const rows: [string, ReactNode][] = [
    ["File", proof.filename],
    ["SHA-256", (
      <>
        <span className="break-all">{proof.sha256}</span>
        <span className="block font-sans text-muted">SHA-256 of the file you pasted. Check it with <code className="font-mono">shasum -a 256 &lt;file&gt;</code>.</span>
      </>
    )],
    ["Packages", String(proof.packages)],
    ["OSV.dev", formatDate(proof.checkedAt)],
    ["CISA KEV", `refreshed ${formatDate(proof.kevRefreshedAt)}`],
    ["EPSS", formatDate(proof.checkedAt)],
  ];
  return (
    <footer className="space-y-3 border-t border-border pt-6 text-meta">
      <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1.5">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted">{label}</dt>
            <dd className="font-mono">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-muted">
        Probably fine means no known exploit pressure, not proven safe. Advisory data from OSV.dev, including the GitHub Advisory Database and PyPA (CC-BY 4.0).
      </p>
    </footer>
  );
}
