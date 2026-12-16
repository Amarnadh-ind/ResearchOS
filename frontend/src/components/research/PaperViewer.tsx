"use client";

import { useMemo, useState } from "react";
import { Download, Copy, Check, Printer } from "lucide-react";
import type { Paper } from "@/lib/types";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

interface PaperViewerProps {
  markdown: string;
  title: string;
  paper?: Paper | null;
  isStreaming?: boolean;
  sessionId?: string | null;
  isComplete?: boolean;
}

type View = "typeset" | "text";

export function PaperViewer({ markdown, title, paper, isStreaming, sessionId, isComplete }: PaperViewerProps) {
  const [copied, setCopied] = useState(false);
  const canTypeset = Boolean(paper && sessionId && isComplete);
  const [chosenView, setChosenView] = useState<View | null>(null);
  const view: View = chosenView ?? (canTypeset ? "typeset" : "text");

  const content = useMemo(() => {
    if (markdown && markdown.trim()) return markdown;
    if (paper) return buildPaperMarkdown(paper);
    return "";
  }, [markdown, paper]);

  const fileBase = (paper?.title || title).replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 80) || "paper";

  const handleCopy = async () => {
    await navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    const blob = new Blob([content], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${fileBase}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!content && !isStreaming) {
    return (
      <div className="flex h-full items-center justify-center px-6">
        <div className="max-w-sm text-center">
          <p className="font-serif text-[20px] text-[var(--color-text-primary)]">Nothing written yet.</p>
          <p className="mt-2 text-[14px] text-[var(--color-text-muted)]">
            The draft shows up here once the sources have been read, usually three or four minutes in.
          </p>
        </div>
      </div>
    );
  }

  if (isStreaming && !content) {
    return <PaperViewerSkeleton />;
  }

  return (
    <div className="flex h-full flex-col">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3 border-b border-[var(--color-border)] px-4 py-2 sm:px-6">
        {canTypeset ? (
          <div className="inline-flex rounded-[4px] border border-[var(--color-border)] p-[3px]" role="group" aria-label="Paper view">
            {([
              ["typeset", "Typeset"],
              ["text", "Plain text"],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setChosenView(key)}
                aria-pressed={view === key}
                className={`rounded-[3px] px-3 py-1 text-[13px] transition-colors ${
                  view === key
                    ? "bg-[var(--color-bg-card)] text-[var(--color-text-primary)] shadow-[0_1px_2px_rgba(27,26,23,0.12)]"
                    : "text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        ) : (
          <span className="text-[13px] text-[var(--color-text-muted)]">
            {isStreaming ? (
              <span className="inline-flex items-center gap-2">
                <span className="status-dot running" aria-hidden />
                Writing…
              </span>
            ) : (
              "Draft"
            )}
          </span>
        )}

        <div className="ml-auto flex items-center gap-1">
          <button onClick={handleCopy} className="btn btn-quiet" title="Copy the Markdown">
            {copied ? <Check className="h-4 w-4 text-[var(--color-success)]" /> : <Copy className="h-4 w-4" />}
            <span className="hidden sm:inline">{copied ? "Copied" : "Copy"}</span>
          </button>
          <button onClick={handleDownload} className="btn btn-quiet" title="Download as Markdown">
            <Download className="h-4 w-4" />
            <span className="hidden sm:inline">Markdown</span>
          </button>
          {canTypeset && (
            <a
              href={`${API_URL}/api/research/${sessionId}/preview?print=1`}
              target="_blank"
              rel="noopener noreferrer"
              title="Opens the typeset paper with your browser's print dialog. Choose “Save as PDF”."
              className="btn btn-primary !min-h-8 !text-[13px]"
            >
              <Printer className="h-4 w-4" />
              Save as PDF
            </a>
          )}
        </div>
      </div>

      {view === "typeset" && canTypeset ? (
        <div className="flex-1 overflow-hidden bg-[var(--color-bg-tertiary)]/60 p-0 sm:p-4">
          <iframe
            src={`${API_URL}/api/research/${sessionId}/preview`}
            className="sheet h-full w-full border-0 bg-white sm:mx-auto sm:max-w-[920px] sm:block"
            title="Typeset paper"
          />
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto">
          <article className="mx-auto max-w-[68ch] px-5 py-10 sm:px-8">
            {paper?.title && (
              <h1 className="font-serif text-[30px] font-semibold leading-[1.2] tracking-[-0.01em] text-[var(--color-text-primary)] text-balance">
                {paper.title}
              </h1>
            )}
            {paper?.authors && paper.authors.length > 0 && (
              <p className="mt-2 font-serif italic text-[16px] text-[var(--color-text-muted)]">{paper.authors.join(", ")}</p>
            )}
            {paper?.abstract && (
              <div className="mt-8 border-y border-[var(--color-border)] py-5">
                <p className="font-serif text-[16px] leading-[1.6] text-[var(--color-text-secondary)]">
                  <span className="font-semibold italic text-[var(--color-text-primary)]">Abstract</span>
                  {"—"}
                  {paper.abstract}
                </p>
              </div>
            )}
            <div className={`paper mt-8 ${isStreaming ? "streaming-cursor" : ""}`}>
              <MarkdownContent content={content} skipTitle={Boolean(paper?.title)} />
            </div>
          </article>
        </div>
      )}
    </div>
  );
}

/* ── Plain-text rendering ─────────────────────────────────────────── */

const FIGURE_RE = /<div class="figure-container">[\s\S]*?<div class="figure-caption">([\s\S]*?)<\/div>\s*<\/div>/g;

function stripHtml(text: string): string {
  return text
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

type Block =
  | { kind: "h1" | "h2" | "h3" | "p"; text: string }
  | { kind: "ul" | "ol"; items: string[]; refs?: boolean }
  | { kind: "figure"; caption: string };

function parseBlocks(content: string): Block[] {
  // Figures are SVG inside HTML; the plain view keeps only their caption.
  const withFigures = content.replace(FIGURE_RE, (_, caption: string) => `\n@@FIGURE@@${stripHtml(caption).trim()}\n`);
  const lines = withFigures.split("\n");
  const blocks: Block[] = [];
  let para: string[] = [];
  let list: { kind: "ul" | "ol"; items: string[]; refs?: boolean } | null = null;
  let inReferences = false;

  const flushPara = () => {
    if (para.length) blocks.push({ kind: "p", text: para.join(" ") });
    para = [];
  };
  const flushList = () => {
    if (list) blocks.push(list);
    list = null;
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      flushPara();
      flushList();
      continue;
    }
    if (line.startsWith("@@FIGURE@@")) {
      flushPara();
      flushList();
      blocks.push({ kind: "figure", caption: line.slice(10) });
      continue;
    }
    const heading = line.match(/^(#{1,3})\s+(.*)$/);
    if (heading) {
      flushPara();
      flushList();
      const level = heading[1].length as 1 | 2 | 3;
      inReferences = /^(?:[IVXLC]+\.\s*)?references$/i.test(stripHtml(heading[2]).trim());
      blocks.push({ kind: (`h${level}` as "h1" | "h2" | "h3"), text: stripHtml(heading[2]) });
      continue;
    }
    const bullet = line.match(/^[-*]\s+(.*)$/);
    const numbered = line.match(/^(?:\[\d+\]|\d+\.)\s+(.*)$/);
    if (bullet || numbered) {
      flushPara();
      const kind = bullet ? "ul" : "ol";
      if (!list || list.kind !== kind) {
        flushList();
        list = { kind, items: [], refs: inReferences };
      }
      list.items.push(stripHtml((bullet ?? numbered)![1]));
      continue;
    }
    flushList();
    const text = stripHtml(line);
    if (text.trim()) para.push(text);
  }
  flushPara();
  flushList();
  return blocks;
}

function MarkdownContent({ content, skipTitle }: { content: string; skipTitle?: boolean }) {
  const blocks = useMemo(() => {
    const all = parseBlocks(content);
    if (!skipTitle) return all;
    // The header above already shows the title, authors and abstract, so drop
    // the Markdown's own copy of them (everything before the first real section),
    // keeping only the keywords line.
    const firstSection = all.findIndex(
      (b) => (b.kind === "h2" || b.kind === "h3") && !/^abstract$/i.test(b.text.trim())
    );
    if (firstSection <= 0) return all;
    const keywords = all
      .slice(0, firstSection)
      .filter((b) => b.kind === "p" && /^\*\*keywords?:?\*\*/i.test(b.text));
    return [...keywords, ...all.slice(firstSection)];
  }, [content, skipTitle]);

  return (
    <>
      {blocks.map((b, i) => {
        switch (b.kind) {
          case "h1":
            return <h2 key={i}>{renderInline(b.text)}</h2>;
          case "h2":
          case "h3":
            return b.kind === "h2" ? <h2 key={i}>{renderInline(b.text)}</h2> : <h3 key={i}>{renderInline(b.text)}</h3>;
          case "figure":
            return (
              <p key={i} className="figure-note">
                {b.caption} The chart itself is in the Typeset view.
              </p>
            );
          case "ul":
            return (
              <ul key={i} className="list-disc">
                {b.items.map((it, j) => (
                  <li key={j}>{renderInline(it)}</li>
                ))}
              </ul>
            );
          case "ol":
            return (
              <ol key={i} className={`list-decimal ${b.refs ? "references" : ""}`}>
                {b.items.map((it, j) => (
                  <li key={j}>{renderInline(it)}</li>
                ))}
              </ol>
            );
          default:
            if (/^\*\*keywords?:?\*\*/i.test(b.text))
              return (
                <p key={i} className="!indent-0 font-sans text-[14px] text-[var(--color-text-secondary)]">
                  {renderInline(b.text)}
                </p>
              );
            return <p key={i}>{renderInline(b.text)}</p>;
        }
      })}
    </>
  );
}

const INLINE_RE = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`|\[\d+(?:\s*[-–,]\s*\d+)*\])/g;

function renderInline(text: string): React.ReactNode {
  const parts = text.split(INLINE_RE);
  return parts.map((part, i) => {
    if (!part) return null;
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("`") && part.endsWith("`"))
      return (
        <code key={i} className="rounded-[2px] bg-[var(--color-bg-tertiary)] px-1 font-mono text-[0.85em]">
          {part.slice(1, -1)}
        </code>
      );
    if (/^\[\d/.test(part)) return <span key={i} className="cite">{part}</span>;
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) return <em key={i}>{part.slice(1, -1)}</em>;
    return part;
  });
}

function buildPaperMarkdown(paper: Paper): string {
  const parts: string[] = [];
  if (paper.title) parts.push(`# ${paper.title}\n`);
  if (paper.sections?.length) {
    for (const s of paper.sections) {
      parts.push(`## ${s.heading}\n\n${s.content}\n`);
    }
  }
  if (paper.references?.length) {
    parts.push(`## References\n`);
    paper.references.forEach((r, i) => parts.push(`${i + 1}. ${r}`));
  }
  return parts.join("\n");
}

function PaperViewerSkeleton() {
  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-[var(--color-border)] px-6 py-3">
        <div className="skeleton skeleton-text w-32" />
      </div>
      <div className="flex-1 overflow-hidden">
        <div className="mx-auto max-w-[68ch] space-y-5 px-8 py-10">
          <div className="skeleton h-7 w-3/4" />
          <div className="skeleton skeleton-text w-40" />
          <div className="space-y-2.5 pt-4">
            {[100, 96, 100, 88, 100, 70].map((w, i) => (
              <div key={i} className="skeleton skeleton-text" style={{ width: `${w}%` }} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
