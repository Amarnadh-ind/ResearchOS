"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { RefreshCw } from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

interface ProviderHealth {
  status: string;
  connected: boolean;
  latency: number;
  model_name: string;
  display_name: string;
  provider: string;
}

async function fetchHealth(): Promise<Record<string, ProviderHealth> | null> {
  try {
    const res = await fetch(`${API_URL}/api/diagnostics/providers/details`, { cache: "no-store" });
    if (!res.ok) return null;
    const data = await res.json();
    return (data.providers ?? data) as Record<string, ProviderHealth>;
  } catch {
    // The badge is informational; a sleeping backend just hides it.
    return null;
  }
}

export function ModelHealthBadges() {
  const [providers, setProviders] = useState<Record<string, ProviderHealth> | null>(null);
  const [open, setOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    const data = await fetchHealth();
    if (data) setProviders(data);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = () => fetchHealth().then((data) => { if (!cancelled && data) setProviders(data); });
    load();
    const interval = setInterval(load, 30000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!providers) return null;

  const entries = Object.entries(providers);
  if (entries.length === 0) return null;
  const onlineCount = entries.filter(([, p]) => p.connected).length;
  const state = onlineCount === entries.length ? "online" : onlineCount > 0 ? "degraded" : "offline";

  return (
    <div className="relative" ref={rootRef}>
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={`Language models: ${onlineCount} of ${entries.length} answering`}
        className={`health-badge ${state}`}
      >
        <span className="status-dot" aria-hidden />
        <span className="hidden sm:inline font-sans">Models</span>
        <span className="tabular">{onlineCount}/{entries.length}</span>
      </button>

      {open && (
        <div className="glass-panel absolute right-0 top-full z-50 mt-2 w-72 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="eyebrow">Language models</span>
            <button
              onClick={refresh}
              className="btn btn-quiet !min-h-7 !px-2"
              aria-label="Check again"
              title="Check again"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
            </button>
          </div>
          <ul className="divide-y divide-[var(--color-border)]">
            {entries.map(([key, health]) => (
              <li key={key} className="flex items-center justify-between gap-3 py-2 text-[13px]">
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className={`status-dot ${
                      health.connected ? "completed" : health.status === "cooldown" ? "pending" : "error"
                    }`}
                    aria-hidden
                  />
                  <span className="truncate text-[var(--color-text-primary)]">{health.display_name || key}</span>
                </span>
                <span className="shrink-0 font-mono text-[12px] text-[var(--color-text-muted)]">
                  {health.connected
                    ? health.latency > 0
                      ? `${health.latency} ms`
                      : "ok"
                    : health.status === "cooldown"
                    ? "resting"
                    : "not answering"}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[12px] leading-snug text-[var(--color-text-muted)]">
            A run falls back to the next model when one is busy or out of quota.
          </p>
        </div>
      )}
    </div>
  );
}
