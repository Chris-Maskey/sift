import { useAction, useConvexAuth, useQuery } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { api } from "../../convex/_generated/api";
import { GitHubMark, INSTALL_URL, TopBar } from "./auth.tsx";
import { LoaderLine } from "./home.tsx";
import { button } from "./primitives.tsx";

const CHECKING = "Checking the installation with GitHub";
const READING = "Reading your lockfiles from GitHub";
const NOT_YOURS = "This installation belongs to another GitHub account.";
const REQUEST = "Waiting for an owner of the organization to approve the install. We'll email you when it's done.";
const FAILED = "We couldn't check the installation with GitHub. Try again.";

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
  const home = useQuery(api.app.home);
  const installed = home && home.installations > 0 && ret.kind === "none";

  // Once the first sync ends (or fails), /app shows the verdict or says what failed.
  useEffect(() => {
    if (installed && !home.reading) location.replace("/app");
  }, [installed, home?.reading]);

  // The page's one live region (docs/ui.md, Accessibility): the step, or what went wrong.
  const announcement =
    ret.kind === "checking" ? CHECKING
    : installed ? READING
    : ret.kind === "not_yours" ? NOT_YOURS
    : ret.kind === "request" ? REQUEST
    : ret.kind === "failed" ? FAILED
    : "";

  return (
    <main className="mx-auto max-w-[680px] space-y-16 px-4 py-16 sm:px-6 sm:py-24">
      <p aria-live="polite" className="sr-only">{announcement}</p>
      <header className="space-y-5">
        <TopBar />
      </header>

      {ret.kind === "checking" ? (
        <LoaderLine text={CHECKING} />
      ) : installed ? (
        <LoaderLine text={READING} />
      ) : (
        <section className="space-y-4">
          <h1 className="text-headline">Install the Sift GitHub App</h1>
          <p className="font-mono text-meta">Contents: read. Metadata: read. Nothing else.</p>
          <p className="text-body text-muted">
            GitHub can't limit read access to some files, so the app could read any file in the repos you pick. We fetch only lockfiles, and we never store them. We store only package names and versions.
          </p>
          {ret.kind === "not_yours" ? <p className="text-body">{NOT_YOURS}</p> : null}
          {ret.kind === "request" ? <p className="text-body">{REQUEST}</p> : null}
          {ret.kind === "failed" ? <p className="text-body">{FAILED}</p> : null}
          <a href={INSTALL_URL} className={button({ intent: "primary" })}>
            <GitHubMark />
            Install on GitHub
          </a>
        </section>
      )}
    </main>
  );
}
