import { Menu } from "@base-ui/react/menu";
import { HandleSSOCallback, useAuth, useClerk, useSignIn, useUser } from "@clerk/react";
import { useAction, useConvexAuth } from "convex/react";
import { useEffect, useState } from "react";
import { api } from "../../convex/_generated/api";
import { Button, button } from "./primitives.tsx";

const FAILED = "/?sign_in=failed";

/** Starts GitHub sign-in straight away: no Clerk sign-in screen (docs/ui.md, Routes). */
function useGitHubSignIn() {
  const { signIn } = useSignIn();
  const [failed, setFailed] = useState(() => new URLSearchParams(location.search).has("sign_in"));
  async function start() {
    setFailed(false);
    const { error } = await signIn.sso({ strategy: "oauth_github", redirectUrl: "/app", redirectCallbackUrl: "/sso-callback" });
    if (error) setFailed(true);
  }
  return { failed, start: () => void start() };
}

function GitHubMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4 fill-current">
      <path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z" />
    </svg>
  );
}

/** The main call to action at the end of the landing page. Hidden once signed in: the top bar has the account. */
export function SignInWithGitHub() {
  const { isLoaded, isSignedIn } = useAuth();
  const { failed, start } = useGitHubSignIn();
  if (!isLoaded || isSignedIn) return null;
  return (
    <div className="space-y-2">
      <Button intent="primary" onClick={start}>
        <GitHubMark />
        Sign in with GitHub
      </Button>
      <p aria-live="polite" className="text-meta text-muted">{failed ? "Sign-in didn't finish. Try again." : ""}</p>
    </div>
  );
}

/** Wordmark on the left; on the right, sign-in when signed out, the account menu when signed in. */
export function TopBar() {
  const { isLoaded, isSignedIn } = useAuth();
  const { start } = useGitHubSignIn();
  useStoreUser();
  return (
    <nav aria-label="Account" className="flex min-h-9 items-center justify-between gap-4">
      <p className="font-mono text-meta text-muted">Sift</p>
      {!isLoaded ? null : isSignedIn ? (
        <AccountMenu />
      ) : (
        <Button size="sm" onClick={start}>
          <GitHubMark />
          Sign in with GitHub
        </Button>
      )}
    </nav>
  );
}

const slug = import.meta.env.VITE_GITHUB_APP_SLUG;
/** The App's own page: install it, or change the repos it can read. */
export const INSTALL_URL = typeof slug === "string" && slug ? `https://github.com/apps/${slug}/installations/new` : "https://github.com/settings/installations";

/** Once Convex accepts the Clerk session, create or update the user's row (convex/users.ts). */
function useStoreUser() {
  const { isAuthenticated } = useConvexAuth();
  const store = useAction(api.users.store);
  useEffect(() => {
    if (isAuthenticated) void store({});
  }, [isAuthenticated, store]);
}

const MENU_ITEM = "flex h-9 cursor-default items-center rounded-badge px-3 text-body outline-none data-[highlighted]:bg-surface-2";

function AccountMenu() {
  const { user } = useUser();
  const { signOut } = useClerk();
  if (!user) return null;
  const login = user.externalAccounts.find((account) => account.provider === "github")?.username ?? user.username;
  const email = user.primaryEmailAddress?.emailAddress;

  return (
    <Menu.Root>
      <Menu.Trigger className={button({ intent: "ghost", size: "sm", className: "-mr-3" })}>
        <img src={user.imageUrl} alt="" className="size-6 rounded-full" />
        {login ? `@${login}` : "Account"}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="end" sideOffset={6}>
          <Menu.Popup className="menu-popup w-max min-w-56 max-w-[min(20rem,calc(100vw-2rem))] rounded-card border border-border bg-surface p-1 shadow-popup">
            <Menu.Group>
              <Menu.GroupLabel className="block px-3 py-2">
                <span className="block font-medium text-body">{user.fullName ?? login}</span>
                {email ? (
                  <>
                    <span className="mt-0.5 block text-meta text-muted">Digest goes to</span>
                    <span className="block truncate text-meta" title={email}>{email}</span>
                  </>
                ) : null}
              </Menu.GroupLabel>
              <Menu.Separator className="my-1 h-px bg-border" />
              <Menu.LinkItem href={INSTALL_URL} className={MENU_ITEM}>
                Manage repos on GitHub
              </Menu.LinkItem>
              <Menu.Item onClick={() => void signOut()} className={MENU_ITEM}>
                Sign out
              </Menu.Item>
            </Menu.Group>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

/** /sso-callback. Clerk shows its bot check here when Protect challenges a new account. */
export function SsoCallback() {
  return (
    <main className="mx-auto max-w-[680px] space-y-2 px-4 py-16 sm:px-6 sm:py-24">
      <p className="text-body">Signing you in…</p>
      <a href="/" className="text-meta text-muted underline">
        Back to Sift
      </a>
      <HandleSSOCallback
        navigateToApp={({ decorateUrl }) => location.replace(decorateUrl("/app"))}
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
