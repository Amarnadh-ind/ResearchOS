"use client";

import { Plus } from "lucide-react";
import { ModelHealthBadges } from "@/components/research/ModelHealthBadges";

const REPO_URL = "https://github.com/amarnadh-ind/researchos";

interface HeaderProps {
  isRunning: boolean;
  status: string | null;
  hasSession?: boolean;
  topic?: string | null;
  onNewSession?: () => void;
}

const STATUS_LABEL: Record<string, string> = {
  completed: "Finished",
  failed: "Stopped with an error",
  cancelled: "Cancelled",
};

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`font-serif text-[22px] font-semibold tracking-[-0.015em] text-[var(--color-text-primary)] ${className}`}>
      Research<span className="text-[var(--color-mark)]">OS</span>
    </span>
  );
}

export function Header({ isRunning, status, hasSession = false, topic, onNewSession }: HeaderProps) {
  const statusText = isRunning ? "Working" : status ? STATUS_LABEL[status] ?? null : null;

  return (
    <header className="relative z-20 shrink-0 border-b border-[var(--color-border)] bg-[var(--color-bg-primary)]">
      <div className={`flex h-14 items-center gap-4 px-4 sm:px-6 ${hasSession ? "" : "mx-auto max-w-[1160px] sm:!px-8"}`}>
      <Wordmark className="shrink-0" />

      {hasSession && topic && (
        <div className="hidden md:flex min-w-0 items-center gap-3 border-l border-[var(--color-border)] pl-4">
          <span className="truncate font-serif italic text-[16px] text-[var(--color-text-secondary)]" title={topic}>
            {topic}
          </span>
        </div>
      )}

      <div className="ml-auto flex items-center gap-2 sm:gap-3">
        {hasSession && statusText && (
          <span className="hidden sm:inline-flex items-center gap-2 text-[13px] text-[var(--color-text-secondary)]">
            <span
              className={`status-dot ${
                isRunning ? "running" : status === "completed" ? "completed" : "error"
              }`}
            />
            {statusText}
          </span>
        )}

        {hasSession && <ModelHealthBadges />}

        {!hasSession && (
          <>
            <a href="#how-it-works" className="hidden sm:inline text-[14px] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]">
              How it works
            </a>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-ghost"
            >
              Source on GitHub
            </a>
          </>
        )}

        {hasSession && onNewSession && (
          <button onClick={onNewSession} className="btn btn-ghost">
            <Plus className="h-4 w-4" aria-hidden />
            New paper
          </button>
        )}
      </div>
      </div>
    </header>
  );
}
