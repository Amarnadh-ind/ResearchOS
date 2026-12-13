"use client";

import { useEffect, useRef, useCallback, useState } from "react";
import type { WSMessage } from "@/lib/types";

const WS_URL = process.env.NEXT_PUBLIC_WS_URL || "ws://localhost:8000";
const BASE_DELAY_MS = 1000;
const MAX_DELAY_MS = 30000;
const HEARTBEAT_INTERVAL_MS = 20000;
/** Server closes with 1000 after pipeline_complete, 4404 for unknown sessions. */
const NO_RETRY_CODES = new Set([1000, 4404]);

/** Exponential backoff with full jitter, capped. */
export function backoffDelay(attempt: number, random: () => number = Math.random): number {
  const ceiling = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** attempt);
  return Math.round(ceiling / 2 + random() * (ceiling / 2));
}

/**
 * Resumable research event stream.
 *
 * - Tracks the last agent_event `seq` and reconnects with `?since=<seq>`, so a
 *   dropped connection never duplicates or loses activity events.
 * - Retries indefinitely with capped, jittered backoff while the session is
 *   live; a dropped socket is not a failed research task.
 * - `resyncCount` increments on every successful *re*connect so callers can
 *   re-read authoritative state from the REST API.
 */
export function useWebSocket(sessionId: string | null) {
  const wsRef = useRef<WebSocket | null>(null);
  const attemptRef = useRef(0);
  const lastSeqRef = useRef(0);
  const hasConnectedRef = useRef(false);
  const stoppedRef = useRef(false);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heartbeatTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const connectRef = useRef<(() => void) | null>(null);

  const [isConnected, setIsConnected] = useState(false);
  const [connectedSessionId, setConnectedSessionId] = useState<string | null>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [resyncCount, setResyncCount] = useState(0);
  const [closeReason, setCloseReason] = useState<string | null>(null);
  const [messageState, setMessageState] = useState<{
    sessionId: string | null;
    messages: WSMessage[];
    lastMessage: WSMessage | null;
  }>({ sessionId: null, messages: [], lastMessage: null });

  const clearTimers = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (heartbeatTimerRef.current) {
      clearInterval(heartbeatTimerRef.current);
      heartbeatTimerRef.current = null;
    }
  }, []);

  const cleanup = useCallback(() => {
    clearTimers();
    if (wsRef.current) {
      const ws = wsRef.current;
      wsRef.current = null;
      ws.close(1000);
    }
  }, [clearTimers]);

  const connect = useCallback(() => {
    if (!sessionId) return;
    cleanup();
    stoppedRef.current = false;

    const ws = new WebSocket(`${WS_URL}/ws/research/${sessionId}?since=${lastSeqRef.current}`);
    wsRef.current = ws;

    ws.onopen = () => {
      if (wsRef.current !== ws) return;
      const isReconnect = hasConnectedRef.current;
      hasConnectedRef.current = true;
      attemptRef.current = 0;
      setIsConnected(true);
      setConnectedSessionId(sessionId);
      setReconnecting(false);
      setCloseReason(null);
      if (isReconnect) setResyncCount((n) => n + 1);
      heartbeatTimerRef.current = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "ping" }));
      }, HEARTBEAT_INTERVAL_MS);
    };

    ws.onmessage = (event) => {
      if (wsRef.current !== ws) return;
      let msg: WSMessage;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      if (msg.type === "pong" || msg.type === "heartbeat") return;
      if (msg.type === "agent_event" && typeof msg.seq === "number") {
        if (msg.seq <= lastSeqRef.current) return; // duplicate after reconnect
        lastSeqRef.current = msg.seq;
      }
      if (msg.type === "error") {
        setCloseReason(String((msg.data as Record<string, unknown> | undefined)?.code ?? "error"));
      }
      setMessageState((prev) => {
        const messages = prev.sessionId === sessionId ? prev.messages : [];
        return { sessionId, messages: [...messages, msg], lastMessage: msg };
      });
    };

    ws.onclose = (event) => {
      if (wsRef.current !== ws) return; // closed by cleanup or superseded
      wsRef.current = null;
      clearTimers();
      setIsConnected(false);
      setConnectedSessionId(null);
      if (stoppedRef.current || NO_RETRY_CODES.has(event.code)) {
        setReconnecting(false);
        if (event.code === 4404) setCloseReason("session_not_found");
        return;
      }
      const delay = backoffDelay(attemptRef.current);
      attemptRef.current += 1;
      setReconnecting(true);
      reconnectTimerRef.current = setTimeout(() => connectRef.current?.(), delay);
    };
    // onerror is always followed by onclose; reconnect logic lives there.
  }, [sessionId, cleanup, clearTimers]);

  const disconnect = useCallback(() => {
    stoppedRef.current = true;
    cleanup();
  }, [cleanup]);

  const manualReconnect = useCallback(() => {
    attemptRef.current = 0;
    connect();
  }, [connect]);

  useEffect(() => {
    connectRef.current = connect;
  }, [connect]);

  // New session: start a fresh event log position.
  useEffect(() => {
    lastSeqRef.current = 0;
    attemptRef.current = 0;
    hasConnectedRef.current = false;
  }, [sessionId]);

  useEffect(() => {
    connect();
    return () => disconnect();
  }, [connect, disconnect]);

  // Reconnect promptly when the tab comes back online.
  useEffect(() => {
    const onOnline = () => {
      if (!wsRef.current && sessionId && !stoppedRef.current) manualReconnect();
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [sessionId, manualReconnect]);

  const isActiveSession = messageState.sessionId === sessionId;

  return {
    isConnected: isConnected && connectedSessionId === sessionId,
    reconnecting,
    resyncCount,
    closeReason,
    messages: isActiveSession ? messageState.messages : [],
    lastMessage: isActiveSession ? messageState.lastMessage : null,
    manualReconnect,
  };
}
