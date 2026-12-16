import { cva, type VariantProps } from "class-variance-authority";
import { CircleCheck, Clock, Copy, Eye, TriangleAlert } from "kubai-icons-react/line";
import { type ComponentProps, useEffect, useRef, useState } from "react";
import type { Fix } from "../core/commands.ts";
import type { Bucket } from "../core/rules.ts";

export const button = cva(
  "press inline-flex items-center justify-center gap-2 rounded-control font-medium whitespace-nowrap disabled:opacity-50",
  {
    variants: {
      intent: {
        primary: "bg-accent text-on-accent hover:bg-accent/90",
        secondary: "border border-border-control bg-surface text-text hover:bg-surface-2",
        ghost: "text-muted hover:text-text",
      },
      size: { sm: "h-9 px-3 text-meta", md: "h-10 px-4 text-body" },
    },
    defaultVariants: { intent: "secondary", size: "md" },
  },
);

export function Button({ intent, size, className, ...props }: ComponentProps<"button"> & VariantProps<typeof button>) {
  return <button type="button" className={button({ intent, size, className })} {...props} />;
}

const STATUS = {
  "act-now": { label: "Act now", Icon: TriangleAlert, text: "text-act-now", soft: "bg-act-now-soft", rule: "border-act-now" },
  "fix-week": { label: "Fix this week", Icon: Clock, text: "text-fix-week", soft: "bg-fix-week-soft", rule: "border-fix-week" },
  watching: { label: "Watching", Icon: Eye, text: "text-watching", soft: "bg-watching-soft", rule: "border-watching" },
  fine: { label: "Fine", Icon: CircleCheck, text: "text-fine", soft: "bg-fine-soft", rule: "border-fine" },
} satisfies Record<Bucket, unknown>;

export const statusRule = (bucket: Bucket) => STATUS[bucket].rule;

/** Status is an icon, a word and a color. Never color alone. */
export function StatusBadge({ bucket }: { bucket: Bucket }) {
  const { label, Icon, text, soft } = STATUS[bucket];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-badge px-2 py-0.5 text-meta font-medium ${text} ${soft}`}>
      <Icon size={14} trigger="none" aria-hidden="true" />
      {label}
    </span>
  );
}

/** The command (or file snippet) to copy. Announces "Copied" through the page's live region. */
export function CommandBlock({ fix, announce }: { fix: Fix; announce: (message: string) => void }) {
  if (fix.kind === "advice") return <p className="text-body">{fix.text}</p>;
  const text = fix.kind === "run" ? fix.command : fix.snippet;
  return (
    <div className="space-y-2">
      {fix.kind === "edit" && <p className="text-meta text-muted">Add to {fix.file}:</p>}
      <Snippet text={text} announce={announce} />
      {fix.kind === "run" && fix.fallback && (
        <>
          <p className="text-meta text-muted">If it stays on the old version, add to {fix.fallback.file}:</p>
          <Snippet text={fix.fallback.snippet} announce={announce} />
        </>
      )}
    </div>
  );
}

function Snippet({ text, announce }: { text: string; announce: (message: string) => void }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      announce("Couldn't copy. Select the text.");
      return;
    }
    setCopied(true);
    announce("Copied");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="relative rounded-badge bg-surface-2">
      <pre className="overflow-x-auto py-2.5 pr-12 pl-3 font-mono text-meta whitespace-pre">
        <code>{text}</code>
      </pre>
      <button
        type="button"
        onClick={copy}
        aria-label="Copy command"
        className="press absolute top-1 right-1 grid size-9 place-items-center rounded-control text-muted hover:text-text"
      >
        <span className="copy-icon grid" data-copied={copied || undefined}>
          <Copy size={16} trigger="none" aria-hidden="true" className="copy-icon-from" />
          <CircleCheck size={16} trigger="none" aria-hidden="true" className="copy-icon-to text-fine" />
        </span>
      </button>
    </div>
  );
}
