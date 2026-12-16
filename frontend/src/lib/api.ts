// ── ResearchOS API Client ─────────────────────────────

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
const API_TIMEOUT = 30000; // 30 seconds
// A sleeping free-tier backend takes about a minute to answer its first request.
const WAKE_TIMEOUT = 100000;

export class ApiTimeoutError extends Error {}

async function fetcher<T>(path: string, options?: RequestInit, timeoutMs: number = API_TIMEOUT): Promise<T> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${API_URL}${path}`, {
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      ...options,
    });

    if (!res.ok) {
      const body = await res.text();
      let detail = body;
      try {
        detail = JSON.parse(body).detail ?? body;
      } catch {}
      throw new Error(`${res.status}: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`);
    }

    return (await res.json()) as T;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new ApiTimeoutError(`No answer from the server after ${Math.round(timeoutMs / 1000)}s`);
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

export const api = {
  startResearch: (data: { prompt: string; depth: string; max_sources: number; pages?: number; layout?: string; font?: string; visual_mode?: string }) =>
    fetcher<{ session_id: string; status: string; message: string }>("/api/research", {
      method: "POST",
      body: JSON.stringify({ ...data, output_format: "ieee" }),
    }, WAKE_TIMEOUT),

  getSession: (sessionId: string) =>
    fetcher<Record<string, unknown>>(`/api/research/${sessionId}`),

  getPaper: (sessionId: string) =>
    fetcher<Record<string, unknown>>(`/api/research/${sessionId}/paper`),

  listSessions: () =>
    fetcher<Record<string, unknown>[]>("/api/research"),

  getAgentsStatus: () =>
    fetcher<{ agents: Record<string, unknown>[] }>("/api/agents/status"),

  getPipelineInfo: () =>
    fetcher<{ pipeline: Record<string, unknown>[] }>("/api/agents/pipeline"),

  getPdfHealth: () =>
    fetcher<{ status: string; renderers: Record<string, unknown>; any_renderer_available: boolean }>("/api/diagnostics/pdf"),
};
