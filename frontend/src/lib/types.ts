// ── Research Types ────────────────────────────────────

export type ResearchStatus =
  | "pending"
  | "planning"
  | "searching"
  | "browsing"
  | "reading"
  | "extracting"
  | "critiquing"
  | "analyzing_novelty"
  | "writing"
  | "citing"
  | "formatting"
  | "completed"
  | "failed";

export interface ResearchRequest {
  prompt: string;
  depth: "quick" | "standard" | "deep";
  max_sources: number;
  output_format: string;
}

export interface ResearchResponse {
  session_id: string;
  status: ResearchStatus;
  message: string;
}

export interface AgentEvent {
  agent: string;
  type: string;
  data: Record<string, unknown>;
  timestamp: string;
  session_id?: string;
}

export interface WSMessage {
  type: "agent_event" | "status" | "pipeline_complete" | "paper_chunk" | "pong" | "heartbeat" | "error";
  /** Position in the session event log; agent_event seq values are unique and increasing. */
  seq?: number;
  data?: AgentEvent | Record<string, unknown>;
}

export interface PipelineAgent {
  order: number;
  agent: string;
  description: string;
  status: "pending" | "running" | "completed" | "error" | "skipped";
  duration_ms?: number;
}

export interface PaperSection {
  heading: string;
  content: string;
  subsections?: PaperSection[];
}

export interface Paper {
  title: string;
  authors: string[];
  abstract: string;
  keywords: string[];
  sections: PaperSection[];
  references: string[];
  content_markdown: string;
}

export interface Citation {
  key: string;
  ieee_format: string;
  authors: string[];
  title: string;
  url: string;
  year?: number;
  verified: boolean;
}

export interface Source {
  url: string;
  title: string;
  snippet: string;
  relevance_score: number;
}

export const AGENT_CONFIG: Record<string, { label: string; color: string }> = {
  planner: { label: "Planner", color: "var(--color-agent-planner)" },
  search: { label: "Search", color: "var(--color-agent-search)" },
  firecrawl_extract: { label: "Page fetch", color: "var(--color-agent-browser)" },
  reader: { label: "Reader", color: "var(--color-agent-reader)" },
  claim_extractor: { label: "Claims", color: "var(--color-agent-claims)" },
  critic: { label: "Critic", color: "var(--color-agent-critic)" },
  novelty: { label: "Novelty", color: "var(--color-agent-novelty)" },
  citation: { label: "Citations", color: "var(--color-agent-citation)" },
  citation_novelty: { label: "Citations", color: "var(--color-agent-citation)" },
  writer: { label: "Writer", color: "var(--color-agent-writer)" },
  ieee_formatter: { label: "IEEE layout", color: "var(--color-agent-ieee)" },
  humanizer: { label: "Copy edit", color: "var(--color-agent-humanizer)" },
  page_validator: { label: "Checks", color: "var(--color-agent-validator)" },
};

export const PIPELINE_ORDER = [
  "planner",
  "search",
  "firecrawl_extract",
  "reader",
  "claim_extractor",
  "critic",
  "novelty",
  "citation",
  "writer",
  "ieee_formatter",
  "humanizer",
  "page_validator",
];

export const STATUS_TO_AGENT: Record<string, string> = {
  planning: "planner",
  searching: "search",
  browsing: "firecrawl_extract",
  reading: "reader",
  extracting: "claim_extractor",
  critiquing: "critic",
  analyzing_novelty: "novelty",
  citing: "citation",
  writing: "writer",
  formatting: "ieee_formatter",
  humanizing: "humanizer",
  validating_pages: "page_validator",
};

// ── Pipeline Stages (user-facing progress) ─────────────

export interface PipelineStage {
  key: string;
  label: string;
  /** One plain sentence shown while the stage runs. */
  detail: string;
  agents: string[];
  parallel?: boolean;
}

export const PIPELINE_STAGES: PipelineStage[] = [
  { key: "searching", label: "Search", detail: "Planning queries and fetching pages", agents: ["planner", "search", "firecrawl_extract"] },
  { key: "reading", label: "Read", detail: "Pulling claims out of each source", agents: ["reader", "claim_extractor"], parallel: true },
  { key: "writing", label: "Draft", detail: "Writing sections from the claims", agents: ["critic", "novelty", "writer"] },
  { key: "citing", label: "Cite", detail: "Matching each reference to a page it read", agents: ["citation", "citation_novelty"] },
  { key: "formatting", label: "Typeset", detail: "Laying the paper out in IEEE style", agents: ["ieee_formatter"] },
  { key: "humanizing", label: "Copy edit", detail: "Tightening the prose, facts untouched", agents: ["humanizer"] },
  { key: "exporting", label: "Check", detail: "Final checks on length and references", agents: ["page_validator"] },
];

export function getStageStatus(
  stage: PipelineStage,
  agents: PipelineAgent[]
): "pending" | "active" | "completed" | "error" {
  const stageAgents = agents.filter(a => stage.agents.includes(a.agent));
  if (stageAgents.length === 0) {
    return "pending";
  }
  if (stageAgents.some(a => a.status === "error")) return "error";
  
  const hasRunning = stageAgents.some(a => a.status === "running");
  const allDone = stageAgents.every(a => a.status === "completed" || a.status === "skipped");
  const someDone = stageAgents.some(a => a.status === "completed");
  
  if (stage.parallel) {
    // Check "all done" first: previously any finished part returned "active",
    // so a finished parallel stage (Reading) spun forever.
    if (allDone) return "completed";
    if (hasRunning || someDone) return "active";
    return "pending";
  }
  
  if (hasRunning) return "active";
  if (allDone) return "completed";
  if (someDone) return "active";
  return "pending";
}

export function getCurrentStageIndex(agents: PipelineAgent[]): number {
  for (let i = 0; i < PIPELINE_STAGES.length; i++) {
    const status = getStageStatus(PIPELINE_STAGES[i], agents);
    if (status === "active") return i;
    if (status === "pending") return i;
  }
  return PIPELINE_STAGES.length - 1;
}

// ── Model Health ───────────────────────────────────────

export interface ModelHealth {
  provider: string;
  displayName: string;
  status: "online" | "degraded" | "offline";
  latency?: number;
  model: string;
}
