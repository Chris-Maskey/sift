import { useAction, useConvexAuth, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useRef, useState } from "react";
import { api } from "../../convex/_generated/api";
import { INSTALL_URL, TopBar } from "./auth.tsx";
import { button } from "./primitives.tsx";

type Return = { kind: "none" } | { kind: "checking" } | { kind: "not_yours" } | { kind: "request" } | { kind: "failed" };

/** GitHub's Setup URL: /connect?installation_id=…&setup_action=install|update|request (docs/ui.md, Routes). */
function useInstallReturn(): Return {
  const { isAuthenticated } = useConvexAuth();
  const connect = useAction(api.github.connect);
  const params = useRef(new URLSearchParams(location.search)).current;
  const installationId = Number(params.get("installation_id"));
  const action = params.get("setup_action");
  const [state, setState] = useState<Return>(() =>
    action === "request" ? { kind: "request" } : Number.isSafeInteger(installationId) && installationId > 0 ? { kind: "checking" } : { kind: "none" },
  );
  const started = useRef(false);

  useEffect(() => {
    if (state.kind !== "checking" || !isAuthenticated || started.current) return;
    started.current = true;
    connect({ installationId })
      .then((result) => {
        history.replaceState(null, "", "/connect");
        setState(result === "not_yours" ? { kind: "not_yours" } : { kind: "none" });
      })
      .catch(() => setState({ kind: "failed" }));
  }, [state.kind, isAuthenticated, connect, installationId]);
  return state;
}

export function ConnectPage() {
  const ret = useInstallReturn();
  const status = useQuery(api.github.status);

  return (
    <main className="mx-auto max-w-[680px] space-y-16 px-4 py-16 sm:px-6 sm:py-24">
      <header className="space-y-5">
        <TopBar />
      </header>

      {ret.kind === "checking" ? (
        <p aria-live="polite" className="text-body">Checking the installation with GitHub…</p>
      ) : status && status.installations > 0 && ret.kind === "none" ? (
        <Lockfiles status={status} />
      ) : (
        <section className="space-y-4">
          <h1 className="text-headline">Install the Quiet Deps GitHub App</h1>
          <p className="font-mono text-meta">Contents: read. Metadata: read. Nothing else.</p>
          <p className="text-body text-muted">
            GitHub can't limit read access to some files, so the app could read any file in the repos you pick. We fetch only lockfiles, and we never store them. We store only package names and versions.
          </p>
          {ret.kind === "not_yours" ? <p role="alert" className="text-body">This installation belongs to another GitHub account.</p> : null}
          {ret.kind === "request" ? <p className="text-body">Waiting for an owner of the organization to approve the install. We'll email you when it's done.</p> : null}
          {ret.kind === "failed" ? <p role="alert" className="text-body">We couldn't check the installation with GitHub. Try again.</p> : null}
          <a href={INSTALL_URL} className={button({ intent: "primary" })}>
            Install on GitHub
          </a>
        </section>
      )}
    </main>
  );
}

// shortcut: a plain list of what the sync found; /app replaces it with the verdict (build order, step 5).
function Lockfiles({ status }: { status: NonNullable<FunctionReturnType<typeof api.github.status>> }) {
  return (
    <section className="space-y-4" aria-live="polite">
      <h1 className="text-headline">Connected to GitHub</h1>
      {status.reading ? (
        <p className="text-body text-muted">Reading your lockfiles…</p>
      ) : status.syncFailed ? (
        <p className="text-body">We couldn't read lockfiles from GitHub. We'll try again tomorrow.</p>
      ) : status.projects.length === 0 ? (
        <p className="text-body text-muted">No package-lock.json, pnpm-lock.yaml or uv.lock in the repos you picked.</p>
      ) : (
        <ul className="divide-y divide-border rounded-card border border-border bg-surface">
          {status.projects.map((p, i) => (
            <li key={i} className="px-4 py-3">
              <span className="font-mono text-meta">{p.name}</span>
              {p.reason ? <span className="block text-meta text-muted">{p.reason}</span> : null}
            </li>
          ))}
        </ul>
      )}
      <a href={INSTALL_URL} className="text-meta text-muted underline">Change repos on GitHub</a>
    </section>
  );
}
