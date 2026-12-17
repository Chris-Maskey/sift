import { ClerkProvider, useAuth } from "@clerk/react";
import { ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { SsoCallback } from "./components/auth.tsx";
import { ConnectPage } from "./components/connect.tsx";
import "./index.css";

const url = import.meta.env.VITE_CONVEX_URL;
if (typeof url !== "string") throw new Error("VITE_CONVEX_URL is not set. Run `npx convex dev` once to create .env.local.");
const root = document.getElementById("root");
if (!root) throw new Error("#root is missing from index.html");

/** Route guards (docs/ui.md). Signed in on / goes to /connect until /app exists. */
function Routes() {
  const { isLoaded, isSignedIn } = useAuth();
  const path = location.pathname;
  const target = !isLoaded ? undefined : path === "/connect" && !isSignedIn ? "/" : path === "/" && isSignedIn ? "/connect" : undefined;
  useEffect(() => {
    if (target) location.replace(target);
  }, [target]);
  if (path === "/sso-callback") return <SsoCallback />;
  if (path === "/connect") return isSignedIn ? <ConnectPage /> : null;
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
