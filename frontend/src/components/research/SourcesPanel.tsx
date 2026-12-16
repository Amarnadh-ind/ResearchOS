"use client";

import { useMemo, useState } from "react";
import { ExternalLink, Search } from "lucide-react";
import type { Source } from "@/lib/types";

interface SourcesPanelProps {
  sources: Source[];
}

function getDomain(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}

export function SourcesPanel({ sources }: SourcesPanelProps) {
  const [filter, setFilter] = useState("");

  const filtered = useMemo(() => {
    if (!filter) return sources;
    const q = filter.toLowerCase();
    return sources.filter(
      (s) => s.title?.toLowerCase().includes(q) || s.url?.toLowerCase().includes(q) || s.snippet?.toLowerCase().includes(q)
    );
  }, [sources, filter]);

  const grouped = useMemo(() => {
    const map = new Map<string, Source[]>();
    for (const s of filtered) {
      const domain = getDomain(s.url);
      if (!map.has(domain)) map.set(domain, []);
      map.get(domain)!.push(s);
    }
    return Array.from(map.entries());
  }, [filtered]);

  if (sources.length === 0) {
    return (
      <div className="flex h-full items-center justify-center px-6">
        <div className="max-w-sm text-center">
          <p className="font-serif text-[20px] text-[var(--color-text-primary)]">No sources yet.</p>
          <p className="mt-2 text-[14px] text-[var(--color-text-muted)]">Pages show up here as the search step finds them, grouped by site.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between gap-4 px-4 sm:px-6 py-2.5 border-b border-[var(--color-border)]">
        <div className="flex items-center gap-2">
          <span className="eyebrow">Sources</span>
          <span className="text-[12px] text-[var(--color-text-muted)] font-mono">{sources.length}</span>
        </div>
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--color-text-muted)]" />
          <input
            type="text"
            placeholder="Filter by title or site"
            aria-label="Filter sources"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="h-8 pl-7 pr-2 text-[13px] bg-[var(--color-bg-card)] border border-[var(--color-border)] rounded-[4px] text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:outline-none focus:border-[var(--color-accent)] w-44 sm:w-56"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4">
        {grouped.map(([domain, items]) => (
          <div key={domain} className="mb-4">
            <div className="flex items-center gap-2 mb-1.5">
              <img
                src={`https://www.google.com/s2/favicons?domain=${domain}&sz=16`}
                alt=""
                className="w-3 h-3 rounded-sm"
                onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
              />
              <span className="font-mono text-[12px] text-[var(--color-text-muted)]">
                {domain}
              </span>
              <span className="text-[11px] text-[var(--color-text-muted)] font-mono">
                {items.length}
              </span>
            </div>
            {items.map((source, i) => (
              <a
                key={i}
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group block py-2 px-2.5 rounded-md hover:bg-[var(--color-bg-hover)] transition-colors mb-0.5"
              >
                <div className="flex items-center gap-2 mb-0.5">
                  <span className="font-serif text-[16px] leading-snug text-[var(--color-text-primary)] group-hover:text-[var(--color-accent)] group-hover:underline underline-offset-2 decoration-1 truncate flex-1">
                    {source.title || source.url}
                  </span>
                  {source.relevance_score > 0 && (
                    <span title="How closely the page matches the topic" className={`text-[11px] font-mono ${source.relevance_score >= 0.7 ? "text-[var(--color-success)]" : source.relevance_score >= 0.4 ? "text-[var(--color-accent)]" : "text-[var(--color-text-muted)]"}`}>
                      {(source.relevance_score * 100).toFixed(0)}%
                    </span>
                  )}
                  <ExternalLink className="w-2.5 h-2.5 text-[var(--color-text-muted)] opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                </div>
                {source.snippet && (
                  <p className="text-[13px] text-[var(--color-text-secondary)] line-clamp-2 leading-relaxed">
                    {source.snippet}
                  </p>
                )}
              </a>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
