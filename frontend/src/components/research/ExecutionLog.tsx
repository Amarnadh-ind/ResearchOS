"use client";

import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { formatTimestamp } from "@/lib/utils";
import type { AgentEvent } from "@/lib/types";
import { AGENT_CONFIG } from "@/lib/types";
import { Filter } from "lucide-react";

const VIRTUAL_ITEM_HEIGHT = 28;
const VIRTUAL_OVERSCAN = 20;

interface ExecutionLogProps {
  events: AgentEvent[];
}

export function ExecutionLog({ events }: ExecutionLogProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [containerHeight, setContainerHeight] = useState(600);
  const [filterAgent, setFilterAgent] = useState<string | null>(null);

  const filteredEvents = useMemo(() => {
    if (!filterAgent) return events;
    return events.filter((e) => e.agent === filterAgent);
  }, [events, filterAgent]);

  const uniqueAgents = useMemo(() => {
    return Array.from(new Set(events.map((e) => e.agent)));
  }, [events]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [filteredEvents.length]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerHeight(entry.contentRect.height);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const handleScroll = useCallback(() => {
    if (scrollRef.current) {
      setScrollTop(scrollRef.current.scrollTop);
    }
  }, []);

  const shouldVirtualize = filteredEvents.length > 200;

  const { visibleStart, visibleEnd } = useMemo(() => {
    if (!shouldVirtualize) return { visibleStart: 0, visibleEnd: filteredEvents.length };
    const start = Math.max(0, Math.floor(scrollTop / VIRTUAL_ITEM_HEIGHT) - VIRTUAL_OVERSCAN);
    const visible = Math.ceil(containerHeight / VIRTUAL_ITEM_HEIGHT);
    const end = Math.min(filteredEvents.length, start + visible + VIRTUAL_OVERSCAN * 2);
    return { visibleStart: start, visibleEnd: end };
  }, [shouldVirtualize, scrollTop, containerHeight, filteredEvents.length]);

  const visibleEvents = shouldVirtualize
    ? filteredEvents.slice(visibleStart, visibleEnd)
    : filteredEvents;

  if (events.length === 0) {
    return (
      <div className="flex h-full items-center justify-center px-6">
        <div className="max-w-sm text-center">
          <p className="font-serif text-[20px] text-[var(--color-text-primary)]">The log is empty.</p>
          <p className="mt-2 text-[14px] text-[var(--color-text-muted)]">Every raw event from the server lands here, timestamped.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Toolbar */}
      <div className="flex items-center justify-between px-4 sm:px-6 py-2.5 border-b border-[var(--color-border)]">
        <div className="flex items-center gap-2">
          <span className="eyebrow">Event log</span>
          <span className="text-[12px] text-[var(--color-text-muted)] font-mono">
            {filteredEvents.length} entries
          </span>
          {filterAgent && (
            <button
              onClick={() => setFilterAgent(null)}
              className="text-[12px] text-[var(--color-accent)] hover:underline flex items-center gap-1"
            >
              <Filter className="w-2.5 h-2.5" />
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Agent filter */}
      {uniqueAgents.length > 1 && (
        <div className="flex flex-wrap gap-1 px-4 sm:px-6 py-2 border-b border-[var(--color-border)]">
          {uniqueAgents.map((agent) => {
            const config = AGENT_CONFIG[agent];
            return (
              <button
                key={agent}
                onClick={() => setFilterAgent(filterAgent === agent ? null : agent)}
                aria-pressed={filterAgent === agent}
                className={`min-h-7 px-2.5 rounded-full border text-[12px] transition-colors ${
                  filterAgent === agent
                    ? "border-[var(--color-text-primary)] bg-[var(--color-text-primary)] text-[var(--color-bg-card)]"
                    : "border-[var(--color-border)] text-[var(--color-text-secondary)] hover:border-[var(--color-border-active)]"
                }`}
              >
                {config?.label || agent}
              </button>
            );
          })}
        </div>
      )}

      {/* Log entries */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto bg-[var(--color-bg-card)] py-2 font-mono text-[12px] leading-[28px]"
      >
        {shouldVirtualize && visibleStart > 0 && (
          <div style={{ height: visibleStart * VIRTUAL_ITEM_HEIGHT }} className="shrink-0" />
        )}

        {visibleEvents.map((e, i) => {
          const idx = shouldVirtualize ? visibleStart + i : i;
          return (
            <div
              key={idx}
              className="flex h-[28px] gap-3 px-4 sm:px-6 text-[var(--color-text-muted)] hover:bg-[var(--color-bg-hover)]"
            >
              <span className="text-[var(--color-text-muted)] shrink-0 w-[5.5rem] tabular">
                {e.timestamp ? formatTimestamp(e.timestamp) : "--:--:--"}
              </span>
              <span
                className="shrink-0 w-24 truncate"
                style={{ color: AGENT_CONFIG[e.agent]?.color }}
              >
                {AGENT_CONFIG[e.agent]?.label || e.agent}
              </span>
              <span className="text-[var(--color-text-secondary)] truncate">
                {e.type}
                {e.data && Object.keys(e.data).length > 0 && (
                  <span className="text-[var(--color-text-muted)]">
                    {" "}
                    {JSON.stringify(e.data).slice(0, 120)}
                    {JSON.stringify(e.data).length > 120 ? "..." : ""}
                  </span>
                )}
              </span>
            </div>
          );
        })}

        {shouldVirtualize && visibleEnd < filteredEvents.length && (
          <div
            style={{ height: (filteredEvents.length - visibleEnd) * VIRTUAL_ITEM_HEIGHT }}
            className="shrink-0"
          />
        )}
      </div>
    </div>
  );
}
