"use client";

import { Check, CircleAlert } from "lucide-react";
import type { Citation } from "@/lib/types";

interface CitationPanelProps {
  citations: Citation[];
}

function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function CitationPanel({ citations }: CitationPanelProps) {
  if (citations.length === 0) {
    return (
      <div className="flex h-full items-center justify-center px-6">
        <div className="max-w-sm text-center">
          <p className="font-serif text-[20px] text-[var(--color-text-primary)]">No references yet.</p>
          <p className="mt-2 text-[14px] text-[var(--color-text-muted)]">
            References are built after the draft, and only from pages the run actually fetched.
          </p>
        </div>
      </div>
    );
  }

  const verified = citations.filter((c) => c.verified).length;

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[76ch] px-5 py-8 sm:px-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--color-text-primary)] pb-2">
          <h2 className="font-serif text-[22px] text-[var(--color-text-primary)]">References</h2>
          <span className="text-[13px] text-[var(--color-text-muted)]">
            {verified} of {citations.length} matched to a fetched page
          </span>
        </div>

        <ol className="mt-4">
          {citations.map((c) => (
            <li key={c.key} className="grid grid-cols-[3rem_1fr] gap-x-2 border-b border-[var(--color-border)] py-4">
              <span className="pt-[2px] font-mono text-[13px] text-[var(--color-mark)] tabular">
                {c.key.startsWith("[") ? c.key : `[${c.key}]`}
              </span>
              <div className="min-w-0">
                <p className="font-serif text-[16px] leading-[1.55] text-[var(--color-text-primary)] break-words">{c.ieee_format.replace(/^\[\d+\]\s*/, "")}</p>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]">
                  {c.verified ? (
                    <span className="inline-flex items-center gap-1 text-[var(--color-success)]">
                      <Check className="h-3.5 w-3.5" aria-hidden />
                      Matched to a fetched page
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[var(--color-warning)]">
                      <CircleAlert className="h-3.5 w-3.5" aria-hidden />
                      Not matched
                    </span>
                  )}
                  {c.url && (
                    <a href={c.url} target="_blank" rel="noopener noreferrer" className="text-link font-mono text-[12px]">
                      {domainOf(c.url)}
                    </a>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
