import { ClerkProvider, useAuth } from "@clerk/react";
import { ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { SsoCallback } from "./components/auth.tsx";
import { ConnectPage } from "./components/connect.tsx";
import { HomePage } from "./components/home.tsx";
import "./index.css";

const url = import.meta.env.VITE_CONVEX_URL;
if (typeof url !== "string") throw new Error("VITE_CONVEX_URL is not set. Run `npx convex dev` once to create .env.local.");
const root = document.getElementById("root");
if (!root) throw new Error("#root is missing from index.html");

/** Route guards (docs/ui.md). /app sends a user with no installation to /connect, and /connect sends one with an installation to /app. */
function Routes() {
  const { isLoaded, isSignedIn } = useAuth();
  const path = location.pathname;
  const signedOutOnly = path === "/" && isSignedIn;
  const signedInOnly = (path === "/connect" || path === "/app") && !isSignedIn;
  const target = !isLoaded ? undefined : signedOutOnly ? "/app" : signedInOnly ? "/" : undefined;
  useEffect(() => {
    if (target) location.replace(target);
  }, [target]);
  if (path === "/sso-callback") return <SsoCallback />;
  if (path === "/connect") return isSignedIn ? <ConnectPage /> : null;
  if (path === "/app") return isSignedIn ? <HomePage /> : null;
  return <App />;
}

createRoot(root).render(
  <StrictMode>
    <ClerkProvider afterSignOutUrl="/">
      <ConvexProviderWithClerk client={new ConvexReactClient(url)} useAuth={useAuth}>
        <Routes />
      </ConvexProviderWithClerk>
    </ClerkProvider>
  </StrictMode>,
);
