import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";

const root = document.getElementById("root");
if (!root) throw new Error("#root is missing from index.html");
createRoot(root).render(
  <StrictMode>
    <main className="mx-auto max-w-[680px] px-4 py-16 sm:px-6">
      <h1 className="text-headline sm:text-hero">Do I need to fix anything this week?</h1>
    </main>
  </StrictMode>,
);
