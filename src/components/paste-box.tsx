import { type DragEvent, type RefObject, useState } from "react";
import { Button } from "./primitives.tsx";

export const MAX_BYTES = 20 * 1024 * 1024;

export type Input = { text: string; filename?: string; bytes: number };
export type Summary = { label: string; bytes: number; packages?: number };

const formatBytes = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/**
 * Paste, drop or choose a lockfile. Once read, the text is never rendered: a multi-MB lockfile
 * in a textarea is slow. The textarea is replaced by a summary row with "Clear".
 */
export function PasteBox({ summary, onInput, onTooLarge, onClear, textareaRef }: {
  summary: Summary | undefined;
  onInput: (input: Input) => void;
  onTooLarge: () => void;
  onClear: () => void;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
}) {
  const [dragging, setDragging] = useState(false);

  async function readFile(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_BYTES) return onTooLarge();
    onInput({ text: await file.text(), filename: file.name, bytes: file.size });
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    void readFile(event.dataTransfer.files[0]);
  }

  if (summary) {
    return (
      <div className="flex items-center justify-between gap-4 rounded-card border border-border bg-surface px-4 py-3">
        <p className="min-w-0 break-words font-mono text-meta">
          {summary.label} · {formatBytes(summary.bytes)}
          {summary.packages !== undefined && ` · ${summary.packages} packages`}
        </p>
        <Button size="sm" intent="ghost" onClick={onClear}>Clear</Button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <label htmlFor="lockfile" className="block text-meta text-muted">
        Paste a package-lock.json, pnpm-lock.yaml or uv.lock. The file stays in your browser. Package names and versions go only to OSV.dev.
      </label>
      <textarea
        id="lockfile"
        ref={textareaRef}
        rows={6}
        spellCheck={false}
        placeholder={dragging ? "Drop the lockfile" : "Paste or drop a lockfile here"}
        className={`block w-full resize-none rounded-card border bg-surface p-4 font-mono text-meta placeholder:text-muted ${dragging ? "border-accent" : "border-border-control"}`}
        onPaste={(event) => {
          event.preventDefault();
          const text = event.clipboardData.getData("text");
          const bytes = new TextEncoder().encode(text).length;
          if (bytes > MAX_BYTES) onTooLarge();
          else if (text.trim()) onInput({ text, bytes });
        }}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      />
      {/* The input is visually hidden, so keyboard focus shows on its label. */}
      <label className="inline-block rounded-badge text-meta text-muted has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent">
        Or <span className="cursor-pointer text-accent underline underline-offset-2">choose a file</span>
        <input type="file" className="sr-only" onChange={(event) => void readFile(event.target.files?.[0])} />
      </label>
    </div>
  );
}
