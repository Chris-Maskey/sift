import { useAuth, useClerk, useSignIn } from "@clerk/react";
import { useState } from "react";
import { Button } from "./primitives.tsx";

/** Straight to GitHub: no Clerk sign-in screen (docs/ui.md, Routes). */
export function SignInWithGitHub() {
  const { isLoaded, isSignedIn } = useAuth();
  const { signIn } = useSignIn();
  const { signOut } = useClerk();
  const [failed, setFailed] = useState(false);

  if (!isLoaded) return null;
  // shortcut: signed-in users stay on the landing page with Sign out until /app exists (step 5).
  if (isSignedIn) return <Button intent="secondary" onClick={() => void signOut()}>Sign out</Button>;

  async function start() {
    setFailed(false);
    const { error } = await signIn.sso({ strategy: "oauth_github", redirectUrl: "/", redirectCallbackUrl: "/sso-callback" });
    if (error) setFailed(true);
  }

  return (
    <div className="space-y-2">
      <Button onClick={() => void start()}>Sign in with GitHub</Button>
      <p aria-live="polite" className="text-meta text-muted">{failed ? "Sign-in didn't start. Try again." : ""}</p>
    </div>
  );
}
