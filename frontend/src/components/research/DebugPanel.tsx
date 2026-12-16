"use client";


import { useResearchStore } from "@/stores/research-store";
import { X } from "lucide-react";
import { AGENT_CONFIG } from "@/lib/types";

export function DebugPanel({ onClose }: { onClose?: () => void }) {
  const { currentAgent, events, sources: rawSources, citations: rawCitations, prompt } = useResearchStore();
  const sources = Array.isArray(rawSources) ? rawSources : [];
  const citations = Array.isArray(rawCitations) ? rawCitations : [];

  const debugEvents = events.filter(e => e.type === "debug");
  const latestDebug = debugEvents.length > 0 ? debugEvents[debugEvents.length - 1] : null;

  const activeAgentConfig = currentAgent ? AGENT_CONFIG[currentAgent] : null;

  const debugData = latestDebug?.data as Record<string, unknown> | undefined;
  const currentTopic = (debugData?.topic as string) || prompt || "—";
  const currentPrompt = (debugData?.prompt as string) || "";
  const currentResponse = (debugData?.response as string) || "";

  return (
    <div className="h-full flex flex-col w-full bg-[var(--color-bg-secondary)]">
      {/* Header */}
      <div className="p-3 sm:p-4 border-b border-[var(--color-border)] bg-[var(--color-bg-secondary)] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <h3 className="eyebrow !text-[var(--color-text-primary)]">Model input and output</h3>
        </div>
        <div className="flex items-center gap-2">
          {onClose && (
            <button onClick={onClose} className="text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)] transition-colors">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-3 sm:p-4 flex flex-col gap-3 sm:gap-4 text-[13px]">
        {/* Current Topic */}
        <DebugSection label="Topic">
          <span className="font-semibold text-[var(--color-text-primary)] text-[13px] sm:text-[13px]">{currentTopic}</span>
        </DebugSection>

        {/* Current Agent */}
        <DebugSection label="Step">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[var(--color-text-primary)] capitalize text-[13px] sm:text-[13px]">
              {currentAgent ? (activeAgentConfig?.label ?? currentAgent.replace(/_/g, " ")) : "Idle"}
            </span>
            {activeAgentConfig && (
              <span className="status-dot running" aria-hidden />
            )}
          </div>
        </DebugSection>

        {/* Current Prompt */}
        <DebugSection label="Prompt sent">
          <div className="h-24 sm:h-32 overflow-y-auto p-2 bg-[var(--color-bg-primary)] border border-[var(--color-border)] rounded-[4px] font-mono text-[11px] sm:text-[12px] text-[var(--color-text-secondary)] whitespace-pre-wrap">
            {currentPrompt || "The current step hasn't sent a prompt yet."}
          </div>
        </DebugSection>

        {/* Current LLM Response */}
        <DebugSection label="Model response">
          <div className="h-32 sm:h-44 overflow-y-auto p-2 bg-[var(--color-bg-primary)] border border-[var(--color-border)] rounded-[4px] font-mono text-[11px] sm:text-[12px] text-[var(--color-text-primary)] whitespace-pre-wrap">
            {currentResponse || "Waiting for the model to answer…"}
          </div>
        </DebugSection>

        {/* Current Sources */}
        <DebugSection label="Sources" count={sources.length}>
          <div className="max-h-24 sm:max-h-28 overflow-y-auto p-2 bg-[var(--color-bg-primary)] border border-[var(--color-border)] rounded-[4px] flex flex-col gap-1.5">
            {sources.length === 0 ? (
              <span className="text-[11px] sm:text-[12px] text-[var(--color-text-muted)] italic">None yet.</span>
            ) : (
              sources.map((s, idx) => (
                <div key={idx} className="flex flex-col pb-1.5 border-b border-[var(--color-border)] last:border-b-0">
                  <span className="font-semibold text-[11px] sm:text-[12px] text-[var(--color-text-primary)] truncate">{s.title || "Untitled Source"}</span>
                  <a href={s.url} target="_blank" rel="noreferrer" className="text-[11px] sm:text-[11px] text-[var(--color-accent)] truncate hover:underline">
                    {s.url}
                  </a>
                </div>
              ))
            )}
          </div>
        </DebugSection>

        {/* Current Citations */}
        <DebugSection label="References" count={citations.length}>
          <div className="max-h-24 sm:max-h-28 overflow-y-auto p-2 bg-[var(--color-bg-primary)] border border-[var(--color-border)] rounded-[4px] flex flex-col gap-1">
            {citations.length === 0 ? (
              <span className="text-[11px] sm:text-[12px] text-[var(--color-text-muted)] italic">None yet.</span>
            ) : (
              citations.map((c, idx) => (
                <div key={idx} className="flex items-start gap-1 text-[11px] sm:text-[12px] text-[var(--color-text-secondary)]">
                                    <span>
                    <strong className="text-[var(--color-text-primary)]">{c.key}:</strong> {c.ieee_format}
                  </span>
                </div>
              ))
            )}
          </div>
        </DebugSection>
      </div>
    </div>
  );
}

function DebugSection({
  label,
  icon,
  count,
  children,
}: {
  label: string;
  icon?: React.ReactNode;
  count?: number;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[11px] sm:text-[12px] uppercase font-semibold text-[var(--color-text-muted)] tracking-[0.12em] flex items-center gap-1">
        {icon}
        {label}
        {count !== undefined && (
          <span className="text-[11px] sm:text-[11px] text-[var(--color-text-muted)] font-normal">({count})</span>
        )}
      </span>
      {children}
    </div>
  );
}
