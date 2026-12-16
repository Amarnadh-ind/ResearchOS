"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { AlertTriangle, RefreshCw, X, ArrowRight, PanelRightOpen, PanelRightClose } from "lucide-react";
import { Header, Wordmark } from "@/components/layout/Header";
import { PromptInput } from "@/components/research/PromptInput";
import { AgentStream } from "@/components/research/AgentStream";
import { StageProgress, formatClock } from "@/components/research/StageProgress";
import { SourcesPanel } from "@/components/research/SourcesPanel";
import { PaperViewer } from "@/components/research/PaperViewer";
import { CitationPanel } from "@/components/research/CitationPanel";
import { ClaimGraph } from "@/components/research/ClaimGraph";
import { ExecutionLog } from "@/components/research/ExecutionLog";
import { DiagnosticsTab } from "@/components/research/DiagnosticsTab";
import { DebugPanel } from "@/components/research/DebugPanel";
import { TokenCounter } from "@/components/research/TokenCounter";
import { useResearch } from "@/hooks/useResearch";
import { PIPELINE_STAGES, getStageStatus } from "@/lib/types";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
const REPO_URL = "https://github.com/amarnadh-ind/researchos";

type PanelKey = "stream" | "sources" | "graph" | "paper" | "citations" | "logs" | "diagnostics";

const EXAMPLES = [
  "Freight corridors and the finances of Indian Railways",
  "Solid-state batteries for electric two-wheelers",
  "Groundwater depletion in Punjab since the Green Revolution",
];

export default function HomePage() {
  const research = useResearch();
  const hasSession = research.sessionId !== null;

  return (
    <div className="flex h-[100dvh] flex-col bg-[var(--color-bg-primary)]">
      <Header
        isRunning={research.isRunning}
        status={research.status}
        hasSession={hasSession}
        topic={research.prompt}
        onNewSession={research.reset}
      />
      {hasSession ? <Workspace research={research} /> : <Landing research={research} />}
    </div>
  );
}

type Research = ReturnType<typeof useResearch>;

/* ───────────────────────────── Landing ───────────────────────────── */

function useServerState() {
  // "unknown" → first check in flight; "waking" → it's taking a while, so the
  // free-tier server is probably starting; "awake" → it answered.
  const [state, setState] = useState<"unknown" | "waking" | "awake" | "unreachable">("unknown");

  useEffect(() => {
    let done = false;
    const controller = new AbortController();
    const slow = setTimeout(() => !done && setState("waking"), 2500);
    const giveUp = setTimeout(() => controller.abort(), 100000);
    fetch(`${API_URL}/health`, { cache: "no-store", signal: controller.signal })
      .then((r) => setState(r.ok ? "awake" : "unreachable"))
      .catch(() => setState("unreachable"))
      .finally(() => {
        done = true;
        clearTimeout(slow);
        clearTimeout(giveUp);
      });
    return () => {
      done = true;
      clearTimeout(slow);
      clearTimeout(giveUp);
      controller.abort();
    };
  }, []);

  return state;
}

function Landing({ research }: { research: Research }) {
  const server = useServerState();
  const starting = research.loading;

  return (
    <main className="relative flex-1 overflow-y-auto">
      <section className="mx-auto grid max-w-[1160px] gap-12 px-5 pb-16 pt-12 sm:px-8 sm:pt-20 lg:grid-cols-12 lg:gap-16">
        <div className="lg:col-span-7">
          <h1 className="font-serif text-[40px] leading-[1.05] tracking-[-0.015em] text-[var(--color-text-primary)] sm:text-[56px] text-balance">
            Type a topic. Get back a research paper you can check.
          </h1>
          <p className="mt-6 max-w-[56ch] text-[17px] leading-[1.6] text-[var(--color-text-secondary)] text-pretty">
            ResearchOS searches the web, reads the pages it finds and drafts an IEEE-style paper.
            Every reference points to a page it actually read, and every number in a chart is
            quoted from one of those pages.
          </p>

          <div className="mt-10">
            <PromptInput
              onSubmit={research.startResearch}
              isRunning={research.isRunning || starting}
              examples={EXAMPLES}
            />
          </div>

          <div className="mt-5 min-h-[44px]" aria-live="polite">
            {research.startError ? (
              <p className="flex items-start gap-2 text-[14px] text-[var(--color-error)]">
                <AlertTriangle className="mt-[3px] h-4 w-4 shrink-0" aria-hidden />
                {research.startError}
              </p>
            ) : starting && server !== "awake" ? (
              <p className="text-[14px] text-[var(--color-text-secondary)]">
                Sending your topic. The server was asleep, so this first request can take up to a minute.
              </p>
            ) : (
              <ServerLine state={server} />
            )}
          </div>
        </div>

        <aside className="lg:col-span-5 lg:pt-4">
          <Specimen />
        </aside>
      </section>

      <section id="how-it-works" className="border-t border-[var(--color-border)] bg-[var(--color-bg-secondary)]/50">
        <div className="mx-auto max-w-[1160px] px-5 py-16 sm:px-8">
          <div className="flex flex-wrap items-baseline justify-between gap-4">
            <h2 className="font-serif text-[30px] leading-tight text-[var(--color-text-primary)]">How a paper gets made</h2>
            <p className="text-[14px] text-[var(--color-text-muted)]">Usually 6 to 9 minutes from topic to PDF.</p>
          </div>

          <ol className="mt-10 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, i) => (
              <li key={step.title} className="border-t border-[var(--color-text-primary)] pt-4">
                <span className="font-mono text-[13px] text-[var(--color-mark)] tabular">{String(i + 1).padStart(2, "0")}</span>
                <h3 className="mt-2 font-serif text-[21px] leading-snug text-[var(--color-text-primary)]">{step.title}</h3>
                <p className="mt-2 text-[15px] leading-[1.6] text-[var(--color-text-secondary)]">{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto max-w-[1160px] px-5 py-16 sm:px-8">
        <div className="grid gap-10 lg:grid-cols-12">
          <h2 className="font-serif text-[30px] leading-tight text-[var(--color-text-primary)] lg:col-span-4">
            What it can&rsquo;t do
          </h2>
          <ul className="space-y-5 text-[16px] leading-[1.6] text-[var(--color-text-secondary)] lg:col-span-8">
            {LIMITS.map((l) => (
              <li key={l.lead} className="max-w-[64ch]">
                <span className="font-medium text-[var(--color-text-primary)]">{l.lead}</span> {l.body}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <footer className="border-t border-[var(--color-border)]">
        <div className="mx-auto flex max-w-[1160px] flex-wrap items-center justify-between gap-4 px-5 py-6 text-[14px] text-[var(--color-text-muted)] sm:px-8">
          <span className="flex items-center gap-3">
            <Wordmark className="!text-[17px]" />
            <span>Built by Amarnadh with FastAPI, LangGraph, Firecrawl and Next.js.</span>
          </span>
          <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="text-link">
            Read the source
          </a>
        </div>
      </footer>
    </main>
  );
}

const STEPS = [
  {
    title: "Search",
    body: "A planner turns your topic into search queries. Firecrawl fetches the most promising pages and strips them down to clean text.",
  },
  {
    title: "Read",
    body: "Each page is read for claims: figures, findings, dates. A critic throws out any claim its source doesn’t back up.",
  },
  {
    title: "Write and cite",
    body: "Sections are drafted from the surviving claims. Then the references are checked in code, and any that don’t match a fetched page are dropped.",
  },
  {
    title: "Typeset",
    body: "The paper is set in IEEE two-column style. Charts use only numbers quoted from sources, and the final copy edit is thrown away if it changes a number or a citation.",
  },
];

const LIMITS = [
  {
    lead: "It only cites what it can open.",
    body: "Paywalled journals usually aren’t reachable, so most references are reports, news and open-access pages.",
  },
  {
    lead: "It doesn’t run experiments.",
    body: "Anything that reads like a result is a summary of what the sources report, with the source cited next to it.",
  },
  {
    lead: "Finished papers aren’t stored yet.",
    body: "They live in the server’s memory, so save the PDF when the run ends. A restart clears them.",
  },
];

function ServerLine({ state }: { state: ReturnType<typeof useServerState> }) {
  if (state === "unknown") return null;
  const map = {
    awake: { dot: "completed", text: "Server is up. A new paper takes about 6 to 9 minutes." },
    waking: { dot: "running", text: "Waking the server. Free hosting puts it to sleep when nobody is using it, so this takes about a minute." },
    unreachable: { dot: "error", text: "Can't reach the server right now. You can still try; it may come up in a minute." },
  } as const;
  const m = map[state];
  return (
    <p className="flex items-center gap-2 text-[14px] text-[var(--color-text-muted)]">
      <span className={`status-dot ${m.dot}`} aria-hidden />
      {m.text}
    </p>
  );
}

function SpecimenLines({ widths }: { widths: number[] }) {
  return (
    <>
      {widths.map((w, i) => (
        <div key={i} className="mb-[5px] h-[3px] rounded-full bg-[var(--color-border)]" style={{ width: `${w}%` }} />
      ))}
    </>
  );
}

function SpecimenHead({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-1.5 mt-3 font-serif text-[8.5px] font-semibold tracking-[0.06em] text-[var(--color-text-primary)] first:mt-0">
      {children}
    </div>
  );
}

/** A small drawing of the kind of page that comes out. */
function Specimen() {
  return (
    <figure className="mx-auto max-w-[400px]">
      <div aria-hidden className="sheet relative aspect-[8.5/11] rotate-[0.8deg] rounded-[2px] px-[9%] py-[8%]">
        <div className="text-center font-serif text-[17px] font-semibold leading-[1.2] text-[var(--color-text-primary)]">
          Freight Corridors and the Finances of Indian Railways
        </div>
        <div className="mt-1.5 text-center font-serif text-[11px] italic text-[var(--color-text-muted)]">
          Generated by ResearchOS
        </div>

        <div className="mt-4 font-serif text-[9.5px] leading-[1.45] text-[var(--color-text-secondary)]">
          <span className="font-semibold italic">Abstract</span>—Dedicated freight corridors were meant to win back
          cargo lost to road haulage. This paper reviews what the published traffic and revenue figures show…
        </div>

        <div className="mt-4 grid grid-cols-2 gap-[7%]">
          <div>
            <SpecimenHead>I. INTRODUCTION</SpecimenHead>
            <SpecimenLines widths={[100, 96, 100, 88, 100, 92, 60]} />
            <SpecimenHead>II. BACKGROUND</SpecimenHead>
            <SpecimenLines widths={[100, 94, 100, 97, 100, 70]} />
            <SpecimenHead>III. FREIGHT TRAFFIC</SpecimenHead>
            <SpecimenLines widths={[100, 92, 100, 96, 84]} />
          </div>
          <div>
            <svg viewBox="0 0 100 62" className="w-full">
              <line x1="8" y1="54" x2="98" y2="54" stroke="#6b6558" strokeWidth="0.6" />
              <line x1="8" y1="4" x2="8" y2="54" stroke="#6b6558" strokeWidth="0.6" />
              {[22, 30, 27, 38, 46].map((h, i) => (
                <rect key={i} x={14 + i * 17} y={54 - h} width="10" height={h} fill={i === 4 ? "#1f3a5f" : "#9aa6b5"} />
              ))}
            </svg>
            <div className="mt-1 text-center font-serif text-[7.5px] leading-tight text-[var(--color-text-muted)]">
              Fig. 1. Freight loading by year, quoted from [3].
            </div>
            <div className="mt-2.5">
              <SpecimenLines widths={[100, 94, 100, 72]} />
            </div>
            <SpecimenHead>IV. DISCUSSION</SpecimenHead>
            <SpecimenLines widths={[100, 97, 100, 90, 55]} />
            <SpecimenHead>REFERENCES</SpecimenHead>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="mb-[5px] flex gap-[4px]">
                <span className="font-serif text-[6.5px] leading-[4px] text-[var(--color-mark)]">[{i + 1}]</span>
                <div className="h-[3px] flex-1 rounded-full bg-[var(--color-border)]" style={{ width: `${[90, 76, 84, 68][i]}%` }} />
              </div>
            ))}
          </div>
        </div>

        <div className="absolute bottom-[4%] left-0 right-0 text-center font-serif text-[8px] text-[var(--color-text-muted)]">1</div>
      </div>
      <figcaption className="mt-5 text-center font-serif text-[15px] italic text-[var(--color-text-secondary)]">
        Roughly what comes back: numbered sections, two columns, charts with their source, references at the end.
      </figcaption>
    </figure>
  );
}

/* ───────────────────────────── Workspace ─────────────────────────── */

function useRuntime(startedAt: number | null, completedAt: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!startedAt || completedAt) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [startedAt, completedAt]);
  if (!startedAt) return null;
  return (completedAt ?? now) - startedAt;
}

function Workspace({ research }: { research: Research }) {
  const isComplete = research.status === "completed";
  const isFailed = research.status === "failed";
  const runtime = useRuntime(research.startedAt, research.completedAt);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [debugOpen, setDebugOpen] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);

  const tabs: { key: PanelKey; label: string; count?: number }[] = [
    { key: "stream", label: "Activity" },
    { key: "sources", label: "Sources", count: research.sources.length || undefined },
    { key: "paper", label: "Paper" },
    { key: "citations", label: "Citations", count: research.citations.length || undefined },
    { key: "graph", label: "Graph" },
    { key: "logs", label: "Log" },
    { key: "diagnostics", label: "Diagnostics" },
  ];

  const currentStage = useMemo(() => {
    const active = PIPELINE_STAGES.find((s) => getStageStatus(s, research.agents) === "active");
    return active?.label ?? null;
  }, [research.agents]);

  const lastError = useMemo(() => {
    const ev = [...research.events].reverse().find((e) => e.type === "error");
    const d = (ev?.data ?? {}) as Record<string, unknown>;
    return (d.error as string) || (d.message as string) || research.error || null;
  }, [research.events, research.error]);

  const selectTab = useCallback(
    (key: PanelKey) => {
      research.setActivePanel(key);
      setDrawerOpen(false);
    },
    [research]
  );

  const rail = (
    <>
      <StageProgress agents={research.agents} runtime={runtime} pipelineStatus={research.status} />

      {research.stuckDetected && (
        <div className="mx-5 mb-4 border-l-2 border-[var(--color-warning)] bg-[var(--color-bg-card)] px-3 py-3">
          <p className="text-[14px] text-[var(--color-text-primary)]">No updates for a while.</p>
          <p className="mt-1 text-[13px] text-[var(--color-text-secondary)]">The run may still be going. Reconnecting fetches its latest state.</p>
          <button
            onClick={() => {
              research.recoverStuckSession();
              setDrawerOpen(false);
            }}
            className="btn btn-ghost mt-3 !min-h-8 !text-[13px]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden />
            Reconnect
          </button>
        </div>
      )}

      <dl className="mx-5 mt-auto grid grid-cols-3 gap-2 border-t border-[var(--color-border)] py-4">
        {[
          ["Sources", research.sources.length],
          ["Claims", research.claims],
          ["Citations", research.citations.length],
        ].map(([label, value]) => (
          <div key={label as string}>
            <dt className="text-[12px] text-[var(--color-text-muted)]">{label}</dt>
            <dd className="font-mono text-[18px] text-[var(--color-text-primary)] tabular">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mx-5 pb-4 text-[12px] text-[var(--color-text-muted)]">
        <TokenCounter />
      </div>
    </>
  );

  return (
    <div className="relative flex flex-1 overflow-hidden">
      {/* Progress rail, desktop */}
      <aside className="hidden w-[260px] shrink-0 flex-col overflow-y-auto border-r border-[var(--color-border)] bg-[var(--color-bg-secondary)]/60 md:flex">
        {rail}
      </aside>

      {/* Progress rail, mobile drawer */}
      <AnimatePresence>
        {drawerOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="fixed inset-0 z-40 bg-[#1b1a17]/30 md:hidden"
              onClick={() => setDrawerOpen(false)}
            />
            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "tween", duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
              className="fixed bottom-0 left-0 top-0 z-50 flex w-[280px] flex-col overflow-y-auto bg-[var(--color-bg-secondary)] shadow-xl md:hidden"
              aria-label="Progress"
            >
              <div className="flex items-center justify-between px-5 pt-4">
                <span className="eyebrow">Progress</span>
                <button onClick={() => setDrawerOpen(false)} className="btn btn-quiet !px-2" aria-label="Close progress">
                  <X className="h-4 w-4" />
                </button>
              </div>
              {rail}
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile progress summary */}
        <button
          onClick={() => setDrawerOpen(true)}
          className="flex items-center gap-3 border-b border-[var(--color-border)] px-4 py-2.5 text-left md:hidden"
        >
          <span className={`status-dot ${isComplete ? "completed" : isFailed ? "error" : "running"}`} aria-hidden />
          <span className="flex-1 text-[14px] text-[var(--color-text-primary)]">
            {isComplete ? "Finished" : isFailed ? "Stopped" : currentStage ?? "Starting"}
          </span>
          <span className="font-mono text-[14px] text-[var(--color-text-secondary)] tabular">{formatClock(runtime)}</span>
          <span className="text-[13px] text-[var(--color-accent)]">Details</span>
        </button>

        {/* Tabs */}
        <div className="flex items-center border-b border-[var(--color-border)] px-4 sm:px-6">
          <div role="tablist" aria-label="Run views" className="flex min-w-0 flex-1 gap-5 overflow-x-auto scrollbar-none">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                role="tab"
                aria-selected={research.activePanel === tab.key}
                onClick={() => selectTab(tab.key)}
                className="tab"
              >
                {tab.label}
                {tab.count !== undefined && (
                  <span className="font-mono text-[11px] text-[var(--color-text-muted)] tabular">{tab.count}</span>
                )}
              </button>
            ))}
          </div>

          <div className="ml-4 flex shrink-0 items-center gap-3">
            <span
              className="hidden items-center gap-1.5 text-[12px] text-[var(--color-text-muted)] sm:flex"
              title="Live connection to the research server"
            >
              <span
                className={`status-dot ${
                  isComplete || research.isConnected ? "completed" : research.reconnecting ? "running" : "pending"
                }`}
                aria-hidden
              />
              {isComplete ? "Done" : research.reconnecting ? "Reconnecting" : research.isConnected ? "Live" : "Offline"}
            </span>
            <button
              onClick={() => setDebugOpen((v) => !v)}
              className="btn btn-quiet hidden !px-2 lg:inline-flex"
              aria-pressed={debugOpen}
              title={debugOpen ? "Hide model I/O" : "Show model I/O"}
            >
              {debugOpen ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
              <span className="text-[13px]">Model I/O</span>
            </button>
          </div>
        </div>

        {/* Run finished / failed */}
        <AnimatePresence initial={false}>
          {isComplete && !bannerDismissed && research.activePanel !== "paper" && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden border-b border-[var(--color-border)] bg-[var(--color-bg-card)]"
            >
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
                <p className="font-serif text-[17px] text-[var(--color-text-primary)]">
                  The paper is ready.
                  <span className="ml-2 font-sans text-[14px] text-[var(--color-text-secondary)]">
                    {research.sources.length} sources, {research.citations.length} references, written in {formatClock(runtime)}.
                  </span>
                </p>
                <div className="ml-auto flex items-center gap-2">
                  <button onClick={() => selectTab("paper")} className="btn btn-primary">
                    Read it
                    <ArrowRight className="h-4 w-4" aria-hidden />
                  </button>
                  <button onClick={() => setBannerDismissed(true)} className="btn btn-quiet !px-2" aria-label="Dismiss">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </motion.div>
          )}
          {isFailed && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              className="overflow-hidden border-b border-[var(--color-border)] bg-[var(--color-bg-card)]"
            >
              <div className="flex flex-wrap items-start gap-3 border-l-2 border-[var(--color-error)] px-4 py-3 sm:px-6">
                <AlertTriangle className="mt-[3px] h-4 w-4 shrink-0 text-[var(--color-error)]" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] text-[var(--color-text-primary)]">The run stopped before the paper was finished.</p>
                  {lastError && (
                    <p className="mt-1 break-words font-mono text-[12px] text-[var(--color-text-secondary)]">{lastError}</p>
                  )}
                </div>
                <button onClick={research.reset} className="btn btn-ghost">
                  Try another topic
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="relative min-h-0 flex-1 overflow-hidden">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={research.activePanel}
              role="tabpanel"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.12 }}
              className="h-full"
            >
              {research.activePanel === "stream" && (
                <AgentStream events={research.events} currentAgent={research.currentAgent} />
              )}
              {research.activePanel === "sources" && <SourcesPanel sources={research.sources} />}
              {research.activePanel === "graph" && <ClaimGraph events={research.events} />}
              {research.activePanel === "paper" && (
                <PaperViewer
                  markdown={research.isStreaming ? research.streamingContent : research.markdown}
                  title={research.paper?.title || research.prompt || "paper"}
                  paper={research.paper}
                  isStreaming={research.isStreaming}
                  sessionId={research.sessionId}
                  isComplete={isComplete}
                />
              )}
              {research.activePanel === "citations" && <CitationPanel citations={research.citations} />}
              {research.activePanel === "logs" && <ExecutionLog events={research.events} />}
              {research.activePanel === "diagnostics" && <DiagnosticsTab />}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      {debugOpen && (
        <aside className="hidden w-[340px] shrink-0 overflow-y-auto border-l border-[var(--color-border)] lg:flex">
          <DebugPanel onClose={() => setDebugOpen(false)} />
        </aside>
      )}
    </div>
  );
}
