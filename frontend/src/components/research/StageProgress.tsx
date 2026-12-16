"use client";

import { useMemo } from "react";
import { motion } from "framer-motion";
import { PIPELINE_STAGES, getStageStatus } from "@/lib/types";
import type { PipelineAgent } from "@/lib/types";
import { Check, X } from "lucide-react";

interface StageProgressProps {
  agents: PipelineAgent[];
  runtime?: number | null;
  /** Overall run status from the server; "completed" finishes every stage. */
  pipelineStatus?: string | null;
}

export function formatClock(ms: number | null): string {
  if (ms === null) return "0:00";
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function StageProgress({ agents, runtime, pipelineStatus }: StageProgressProps) {
  const runFinished = pipelineStatus === "completed";
  const stages = useMemo(() => {
    return PIPELINE_STAGES.map((stage) => {
      const status = getStageStatus(stage, agents);
      // The server says the run is complete, so no stage can still be running,
      // even if an agent never sent its own "completed" event.
      return { ...stage, status: runFinished && status !== "error" ? "completed" : status };
    });
  }, [agents, runFinished]);

  const doneCount = stages.filter((s) => s.status === "completed").length;
  const progress = doneCount / stages.length;

  return (
    <div className="px-5 pt-5 pb-4">
      <div className="flex items-baseline justify-between">
        <span className="eyebrow">Elapsed</span>
        <span className="text-[12px] text-[var(--color-text-muted)] tabular">
          {doneCount} of {stages.length} done
        </span>
      </div>
      <div className="mt-1 font-serif text-[34px] leading-none text-[var(--color-text-primary)] [font-variant-numeric:tabular-nums_lining-nums]">
        {formatClock(runtime ?? null)}
      </div>

      <div
        className="mt-4 h-[3px] w-full bg-[var(--color-bg-tertiary)]"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={stages.length}
        aria-valuenow={doneCount}
        aria-label="Pipeline progress"
      >
        <motion.div
          className="h-full bg-[var(--color-text-primary)]"
          initial={false}
          animate={{ width: `${progress * 100}%` }}
          transition={{ duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }}
        />
      </div>

      <ol className="mt-5 relative">
        {stages.map((stage, idx) => {
          const isActive = stage.status === "active";
          const isDone = stage.status === "completed";
          const hasError = stage.status === "error";
          const isLast = idx === stages.length - 1;

          return (
            <li key={stage.key} className="relative flex gap-3 pb-3 last:pb-0">
              {/* Connecting rule between markers */}
              {!isLast && (
                <span
                  aria-hidden
                  className={`absolute left-[11px] top-6 bottom-0 w-px ${
                    isDone ? "bg-[var(--color-text-primary)]/40" : "bg-[var(--color-border)]"
                  }`}
                />
              )}

              <span
                aria-hidden
                className={`relative z-[1] mt-[1px] flex h-[23px] w-[23px] shrink-0 items-center justify-center rounded-full border font-mono text-[11px] tabular transition-colors ${
                  isDone
                    ? "border-[var(--color-text-primary)] bg-[var(--color-text-primary)] text-[var(--color-bg-card)]"
                    : hasError
                    ? "border-[var(--color-error)] bg-[var(--color-bg-card)] text-[var(--color-error)]"
                    : isActive
                    ? "border-[var(--color-mark)] bg-[var(--color-bg-card)] text-[var(--color-mark)]"
                    : "border-[var(--color-border-active)] bg-[var(--color-bg-primary)] text-[var(--color-text-muted)]"
                }`}
              >
                {isDone ? (
                  <Check className="h-3 w-3" strokeWidth={2.5} />
                ) : hasError ? (
                  <X className="h-3 w-3" strokeWidth={2.5} />
                ) : (
                  idx + 1
                )}
                {isActive && (
                  <span className="absolute inset-[-4px] rounded-full border border-[var(--color-mark)]/30 animate-ping [animation-duration:2s]" />
                )}
              </span>

              <div className="min-w-0 pt-[2px]">
                <div
                  className={`text-[14px] leading-tight ${
                    isActive
                      ? "font-medium text-[var(--color-text-primary)]"
                      : isDone
                      ? "text-[var(--color-text-primary)]"
                      : hasError
                      ? "text-[var(--color-error)]"
                      : "text-[var(--color-text-muted)]"
                  }`}
                >
                  {stage.label}
                  <span className="sr-only">
                    {isDone ? " (done)" : isActive ? " (in progress)" : hasError ? " (failed)" : " (waiting)"}
                  </span>
                </div>
                {(isActive || hasError) && (
                  <motion.p
                    initial={{ opacity: 0, y: -2 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`mt-1 font-serif italic text-[14px] leading-snug ${
                      hasError ? "text-[var(--color-error)]" : "text-[var(--color-text-secondary)]"
                    }`}
                  >
                    {hasError ? "This step failed. See the Activity tab for the error." : `${stage.detail}…`}
                  </motion.p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function StageProgressSkeleton() {
  return (
    <div className="px-5 pt-5 pb-4 space-y-4">
      <div className="skeleton skeleton-text w-16" />
      <div className="skeleton h-7 w-20" />
      <div className="skeleton h-[3px] w-full" />
      <div className="space-y-3">
        {Array.from({ length: 7 }).map((_, i) => (
          <div key={i} className="flex items-center gap-3">
            <div className="skeleton skeleton-circle h-[23px] w-[23px]" />
            <div className="skeleton skeleton-text w-24" />
          </div>
        ))}
      </div>
    </div>
  );
}
