import { HandleSSOCallback, useAuth, useClerk, useSignIn } from "@clerk/react";
import { useState } from "react";
import { Button } from "./primitives.tsx";

const FAILED = "/?sign_in=failed";

/** Straight to GitHub: no Clerk sign-in screen (docs/ui.md, Routes). */
export function SignInWithGitHub() {
  const { isLoaded, isSignedIn } = useAuth();
  const { signIn } = useSignIn();
  const { signOut } = useClerk();
  const [failed, setFailed] = useState(() =>
    new URLSearchParams(location.search).has("sign_in"),
  );

  if (!isLoaded) return null;
  // shortcut: signed-in users stay on the landing page with Sign out until /app exists (step 5).
  if (isSignedIn)
    return (
      <Button intent="secondary" onClick={() => void signOut()}>
        Sign out
      </Button>
    );

  async function start() {
    setFailed(false);
    const { error } = await signIn.sso({
      strategy: "oauth_github",
      redirectUrl: "/",
      redirectCallbackUrl: "/sso-callback",
    });
    if (error) setFailed(true);
  }

  return (
    <div className="space-y-2">
      <Button onClick={() => void start()}>Sign in with GitHub</Button>
      <p aria-live="polite" className="text-meta text-muted">
        {failed ? "Sign-in didn't finish. Try again." : ""}
      </p>
    </div>
  );
}

/** /sso-callback. Clerk shows its bot check here when Protect challenges a new account. */
export function SsoCallback() {
  return (
    <main className="mx-auto max-w-[680px] space-y-2 px-4 py-16 sm:px-6 sm:py-24">
      <p className="text-body">Signing you in…</p>
      <a href="/" className="text-meta text-muted underline">
        Back to Quiet Deps
      </a>
      <HandleSSOCallback
        navigateToApp={({ decorateUrl }) => location.replace(decorateUrl("/"))}
        navigateToSignIn={() => location.replace(FAILED)}
        navigateToSignUp={() => {
          // A sign-up that Protect gated during the transfer: run once more as a sign-up, so Clerk solves that gate first.
          if (new URLSearchParams(location.search).get("intent") === "signUp")
            location.replace(FAILED);
          else location.replace("/sso-callback?intent=signUp");
        }}
      />
    </main>
  );
}
