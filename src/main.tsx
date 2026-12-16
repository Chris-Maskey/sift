import { ConvexProvider, ConvexReactClient } from "convex/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import "./index.css";

const url = import.meta.env.VITE_CONVEX_URL;
if (typeof url !== "string") throw new Error("VITE_CONVEX_URL is not set. Run `npx convex dev` once to create .env.local.");
const root = document.getElementById("root");
if (!root) throw new Error("#root is missing from index.html");

createRoot(root).render(
  <StrictMode>
    <ConvexProvider client={new ConvexReactClient(url)}>
      <App />
    </ConvexProvider>
  </StrictMode>,
);
