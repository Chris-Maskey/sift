import { Switch } from "@base-ui/react/switch";
import { useConvex, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useRef, useState } from "react";
import { api } from "../../convex/_generated/api";
import { checkPackages } from "../core/check.ts";
import type { NotScanned, ProjectVerdict } from "../core/email.ts";
import { kevLookupFrom, SourceError } from "../core/sources.ts";
import { summarize } from "../core/verdict.ts";
import { INSTALL_URL, TopBar } from "./auth.tsx";
import { DotmSquare3 } from "./dotmatrix/dotm-square-3.tsx";
import { Button, button } from "./primitives.tsx";
import { ProjectsProof, projectsView, VerdictView } from "./verdict-view.tsx";

type Home = NonNullable<FunctionReturnType<typeof api.app.home>>;
type Project = Home["projects"][number];
type Check =
  | { kind: "checking"; showLoader: boolean; packages: number }
  | { kind: "done"; projects: ProjectVerdict[]; notScanned: NotScanned[]; checkedAt: string; kevRefreshedAt: number }
  | { kind: "error"; message: string };

const LOADER_DELAY_MS = 150;
const LOADER_MIN_MS = 400;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The loader and its step text (docs/ui.md, States). The page's live region announces the step. */
export function LoaderLine({ text }: { text: string }) {
  return (
    <div className="loader-enter flex min-h-[40dvh] items-center justify-center gap-3 text-muted">
      <span aria-hidden="true"><DotmSquare3 size={24} dotSize={4} /></span>
      <span className="text-body">{text}</span>
    </div>
  );
}

function noVerdict(error: unknown): string {
  if (error instanceof SourceError && error.source === "osv") return "We couldn't reach OSV.dev, so there is no verdict this week. Try again.";
  return "We couldn't load current exploit data (CISA KEV / EPSS), so there is no verdict. Try again.";
}

/**
 * /app: the verdict for every project. The browser checks the stored package lists with the same core as the
 * weekly email, so both say the same thing.
 */
export function HomePage() {
  const home = useQuery(api.app.home);
  const convex = useConvex();
  const [check, setCheck] = useState<Check>();
  const [announcement, setAnnouncement] = useState("");
  const run = useRef(0);
  const ready = home && home.installations > 0 && !home.reading && !home.syncFailed;
  // Re-check only when a lockfile changes, not when the email setting does.
  const key = home?.projects.map((p) => (p.kind === "ok" ? p.blobSha : p.name)).join(" ");
  // The verdict of the first scan seen renders still; a new scan (a changed lockfile) plays the entrance.
  const firstKey = useRef(key);
  firstKey.current ??= key;

  useEffect(() => {
    if (home && home.installations === 0) location.replace("/connect");
  }, [home]);

  async function start(projects: Project[]) {
    const id = ++run.current;
    const ok = projects.filter((p) => p.kind === "ok");
    const notScanned = projects.flatMap((p) => (p.kind === "not_scanned" ? [{ name: p.name, reason: p.reason }] : []));
    const packages = ok.reduce((n, p) => n + p.packages.length, 0);
    const text = `Checking ${packages.toLocaleString("en")} packages`;
    setCheck({ kind: "checking", showLoader: false, packages });
    let shownAt: number | undefined;
    const timer = setTimeout(() => {
      shownAt = Date.now();
      if (run.current !== id) return;
      setCheck({ kind: "checking", showLoader: true, packages });
      setAnnouncement(text);
    }, LOADER_DELAY_MS);

    let kevRefreshedAt = 0;
    const kevLookup = kevLookupFrom({ lookup: (cves) => convex.query(api.kev.lookup, { cves }), onRefreshedAt: (at) => { kevRefreshedAt = at; } });
    try {
      const verdicts = await Promise.all(
        ok.map(async (p): Promise<ProjectVerdict> => {
          const { findings } = await checkPackages({ manager: p.manager, packages: p.packages, fetch: window.fetch.bind(window), kevLookup });
          return { name: p.name, lockfile: p.lockfile, blobSha: p.blobSha, packages: p.packages.length, verdict: summarize({ manager: p.manager, findings }) };
        }),
      );
      clearTimeout(timer);
      if (shownAt !== undefined) await sleep(LOADER_MIN_MS - (Date.now() - shownAt));
      if (run.current !== id) return;
      const done: Check = { kind: "done", projects: verdicts, notScanned, checkedAt: new Date().toISOString(), kevRefreshedAt: kevRefreshedAt || Date.now() };
      setCheck(done);
      setAnnouncement(projectsView(verdicts, notScanned).headline);
    } catch (error) {
      clearTimeout(timer);
      if (run.current !== id) return;
      setCheck({ kind: "error", message: noVerdict(error) });
      setAnnouncement(noVerdict(error));
    }
  }

  const projectsRef = useRef<Project[]>([]);
  projectsRef.current = home?.projects ?? [];
  useEffect(() => {
    if (ready && key !== undefined) void start(projectsRef.current);
    // start reads the latest projects through the ref; key says when they changed.
  }, [ready, key]);

  return (
    <main className="mx-auto max-w-[680px] space-y-16 px-4 py-16 sm:px-6 sm:py-24">
      <p aria-live="polite" className="sr-only">{announcement}</p>
      <header className="space-y-5">
        <TopBar />
      </header>
      {home && <Body home={home} check={check} scan={key ?? ""} enter={key !== firstKey.current} retry={() => void start(home.projects)} announce={setAnnouncement} />}
    </main>
  );
}

function Body({ home, check, scan, enter, retry, announce }: { home: Home; check: Check | undefined; scan: string; enter: boolean; retry: () => void; announce: (m: string) => void }) {
  if (home.installations === 0) return null;
  if (home.reading) return <LoaderLine text="Reading your lockfiles from GitHub" />;
  if (home.syncFailed) return <p className="text-body">We couldn't read lockfiles from GitHub, so there is no verdict this week. We'll try again tomorrow.</p>;
  if (home.projects.length === 0) {
    return (
      <section className="space-y-4">
        <p className="text-body">Sift can't see any repos yet.</p>
        <a href={INSTALL_URL} className={button({ intent: "primary" })}>Pick repos on GitHub</a>
      </section>
    );
  }
  if (!check) return null;
  if (check.kind === "checking") return check.showLoader ? <LoaderLine text={`Checking ${check.packages.toLocaleString("en")} packages`} /> : null;
  if (check.kind === "error") {
    return (
      <div className="space-y-3">
        <p className="text-body">{check.message}</p>
        <Button size="sm" onClick={retry}>Try again</Button>
      </div>
    );
  }
  return (
    <>
      <VerdictView
        key={scan}
        enter={enter}
        view={projectsView(check.projects, check.notScanned)}
        footer={<ProjectsProof projects={check.projects} notScanned={check.notScanned} checkedAt={check.checkedAt} kevRefreshedAt={check.kevRefreshedAt} />}
        announce={announce}
      />
      <AllClearSwitch value={home.allClearEmails} />
    </>
  );
}

function AllClearSwitch({ value }: { value: boolean }) {
  const save = useMutation(api.users.setAllClearEmails);
  const [pending, setPending] = useState<boolean>();
  const [failed, setFailed] = useState(false);

  function change(next: boolean) {
    setPending(next);
    setFailed(false);
    save({ value: next })
      .catch(() => setFailed(true))
      .finally(() => setPending(undefined));
  }

  return (
    <section className="space-y-2 border-t border-border pt-6">
      <label className="flex items-start justify-between gap-6">
        <span>
          <span className="block text-body">Email me when all is clear</span>
          <span className="block text-meta text-muted">Act now, Fix this week and no-verdict emails always come.</span>
        </span>
        <Switch.Root checked={pending ?? value} onCheckedChange={change} className="switch">
          <Switch.Thumb className="switch-thumb" />
        </Switch.Root>
      </label>
      <p aria-live="polite" className="text-meta text-muted">{failed ? "Couldn't save. Try again." : ""}</p>
    </section>
  );
}
