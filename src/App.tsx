import { useConvex } from "convex/react";
import { useRef, useState } from "react";
import { api } from "../convex/_generated/api";
import { DotmSquare3 } from "./components/dotmatrix/dotm-square-3.tsx";
import { type Input, PasteBox, type Summary } from "./components/paste-box.tsx";
import { Button } from "./components/primitives.tsx";
import { type Proof, VerdictView } from "./components/verdict-view.tsx";
import { checkLockfile } from "./core/check.ts";
import { MAX_DATA_AGE_MS, SourceError } from "./core/sources.ts";
import { type Verdict, summarize } from "./core/verdict.ts";

type State =
  | { kind: "idle" }
  | { kind: "checking"; showLoader: boolean }
  | { kind: "done"; verdict: Verdict; proof: Proof }
  | { kind: "error"; message: string; retry: boolean };

const MANAGER_FILE = { npm: "package-lock.json", pnpm: "pnpm-lock.yaml", uv: "uv.lock" } as const;
const LOADER_DELAY_MS = 150;
const LOADER_MIN_MS = 400;
const CHECKING = "Checking packages against OSV.dev";
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function errorMessage(error: unknown): string {
  if (error instanceof SourceError && error.source === "osv") return "We couldn't reach OSV.dev. Nothing was checked. Try again.";
  return "We couldn't load current exploit data (CISA KEV / EPSS). Nothing was checked. Try again.";
}

export function App() {
  const convex = useConvex();
  const [state, setState] = useState<State>({ kind: "idle" });
  const [summary, setSummary] = useState<Summary>();
  const [input, setInput] = useState<Input>();
  const [announcement, setAnnouncement] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const run = useRef(0);

  const announce = (message: string) => setAnnouncement(message);
  const fail = (message: string, retry: boolean) => {
    setState({ kind: "error", message, retry });
    announce(message);
  };

  async function check(next: Input) {
    const id = ++run.current;
    setInput(next);
    setSummary({ label: next.filename ?? "Pasted lockfile", bytes: next.bytes });
    setState({ kind: "checking", showLoader: false });
    let shownAt: number | undefined;
    const loaderTimer = setTimeout(() => {
      shownAt = Date.now();
      if (run.current !== id) return;
      setState({ kind: "checking", showLoader: true });
      announce(CHECKING);
    }, LOADER_DELAY_MS);

    let kevRefreshedAt = 0;
    const kevLookup = async (cves: string[]) => {
      const known = new Set<string>();
      for (let i = 0; i < cves.length; i += 2000) {
        const result = await convex.query(api.kev.lookup, { cves: cves.slice(i, i + 2000) }).catch((error: unknown) => {
          throw new SourceError("kev", String(error));
        });
        if (!result || Date.now() - result.refreshedAt > MAX_DATA_AGE_MS) throw new SourceError("kev", "KEV data is missing or older than 72 hours");
        kevRefreshedAt = result.refreshedAt;
        for (const cve of result.known) known.add(cve);
      }
      return known;
    };

    try {
      const [result, hash] = await Promise.all([
        checkLockfile({ text: next.text, ...(next.filename ? { filename: next.filename } : {}), fetch: window.fetch.bind(window), kevLookup }),
        sha256(next.text),
      ]);
      clearTimeout(loaderTimer);
      if (shownAt !== undefined) await sleep(LOADER_MIN_MS - (Date.now() - shownAt));
      if (run.current !== id) return;
      if (result.kind === "unsupported") return fail(result.reason, false);
      if (result.kind === "unrecognized") return fail("This doesn't look like a package-lock.json, pnpm-lock.yaml or uv.lock file.", false);

      const filename = next.filename ?? MANAGER_FILE[result.manager];
      setSummary({ label: filename, bytes: next.bytes, packages: result.packages.length });
      const verdict = summarize({ manager: result.manager, findings: result.findings });
      // A lockfile with no CVEs never asks Convex, so there is no KEV time to show; use now.
      const proof: Proof = { filename, sha256: hash, packages: result.packages.length, checkedAt: result.checkedAt, kevRefreshedAt: kevRefreshedAt || Date.now() };
      setState({ kind: "done", verdict, proof });
      announce(verdict.headline);
    } catch (error) {
      clearTimeout(loaderTimer);
      if (run.current === id) fail(errorMessage(error), true);
    }
  }

  function clear() {
    run.current++;
    setState({ kind: "idle" });
    setSummary(undefined);
    setInput(undefined);
    announce("");
    // The textarea mounts again after the state change.
    requestAnimationFrame(() => textareaRef.current?.focus());
  }

  return (
    <main className="mx-auto max-w-[680px] space-y-16 px-4 py-16 sm:px-6 sm:py-24">
      <p aria-live="polite" className="sr-only">{announcement}</p>

      <header className="space-y-5">
        <p className="font-mono text-meta text-muted">Quiet Deps</p>
        <h1 className="text-[32px] leading-[38px] sm:text-hero">Do I need to fix anything this week?</h1>
        <p className="text-lead text-muted">
          Quiet Deps checks your lockfiles every week and sends one calm email: what to fix, with the exact command, and why the rest is probably fine.
        </p>
        <p className="rounded-badge bg-surface-2 px-3 py-2 font-mono text-meta">
          Quiet Deps: 1 thing to fix in api-server. 11 projects are fine.
        </p>
      </header>

      <section className="space-y-8" aria-label="Check a lockfile">
        <PasteBox
          summary={summary}
          onInput={(next) => void check(next)}
          onTooLarge={() => fail("This file is too large to check in the browser.", false)}
          onClear={clear}
          textareaRef={textareaRef}
        />

        {state.kind === "checking" && state.showLoader && (
          <div className="loader-enter flex items-center gap-3 text-muted">
            {/* The page has one live region; the loader's own status region is hidden. */}
            <span aria-hidden="true"><DotmSquare3 size={24} dotSize={4} /></span>
            <span className="text-body">{CHECKING}</span>
          </div>
        )}

        {state.kind === "error" && (
          <div className="space-y-3">
            <p className="text-body">{state.message}</p>
            {state.retry && input && <Button size="sm" onClick={() => void check(input)}>Try again</Button>}
          </div>
        )}

        {state.kind === "done" && <VerdictView key={state.proof.sha256} verdict={state.verdict} proof={state.proof} announce={announce} />}
      </section>

      <section className="space-y-4">
        <h2 className="text-section">How it works</h2>
        <ol className="list-decimal space-y-2 pl-5 text-body marker:text-muted">
          <li>Sign in with GitHub and pick your repos.</li>
          <li>Every week we read only your lockfiles and check them against OSV.dev, CISA KEV and EPSS.</li>
          <li>You get one email. Most weeks it says you're fine, and shows why.</li>
        </ol>
      </section>

      <section className="space-y-2">
        <h2 className="text-section">What we read and keep</h2>
        <p className="text-body text-muted">
          Read access to the repos you pick, and we fetch only lockfiles. We store package names and versions, never your files. We never ask for write access.
        </p>
      </section>
    </main>
  );
}
