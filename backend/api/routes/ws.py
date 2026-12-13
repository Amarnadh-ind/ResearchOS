"""
WebSocket endpoint for real-time research updates.
Sends previews to the activity stream — full responses stay in backend storage.
"""

import asyncio
import json

import structlog
from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from memory.session import get_session_memory

logger = structlog.get_logger()
router = APIRouter()

# Connected clients per session
_connections: dict[str, list[WebSocket]] = {}

# ── Preview helper ──────────────────────────────────────
PREVIEW_LIMIT = 250
ACTIVITY_MESSAGE_LIMIT = 300

# Keys that contain large payloads — strip from activity events
LARGE_PAYLOAD_KEYS = {
    "prompt",
    "response",
    "raw_llm_output",
    "content",
    "content_markdown",
    "writer_prompt",
}

# Keys that are metadata — keep as-is in activity events
METADATA_KEYS = {
    "provider",
    "model",
    "tokens_in",
    "tokens_out",
    "token_count",
    "cost",
    "latency",
    "latency_ms",
    "response_length",
    "status",
    "topic",
    "agent",
    "type",
    "error",
    "duration_ms",
    "total_claims",
    "total_results",
    "queries_executed",
    "novelty_score",
    "overall_evidence_quality",
}


def preview(text: str | None, limit: int = PREVIEW_LIMIT) -> str:
    """Return a short preview of text for activity display."""
    if not text:
        return ""
    return text[:limit] + "..." if len(text) > limit else text


def strip_event_for_activity(event: dict) -> dict:
    """Strip large payloads from an event, keeping only metadata + previews.

    Full content is stored in backend and accessible via
    Sources, Paper, and Diagnostics tabs.
    """
    if not isinstance(event, dict):
        return event

    result = {}
    data = event.get("data", {})

    # Copy top-level non-data fields
    for k, v in event.items():
        if k != "data":
            result[k] = v

    if not isinstance(data, dict):
        result["data"] = data
        return result

    stripped_data = {}
    for key, value in data.items():
        if key in LARGE_PAYLOAD_KEYS and isinstance(value, str):
            # Replace with preview only
            stripped_data[f"{key}_preview"] = preview(value, ACTIVITY_MESSAGE_LIMIT)
            stripped_data[f"{key}_length"] = len(value)
        elif key in METADATA_KEYS:
            stripped_data[key] = value
        elif isinstance(value, str) and len(value) > ACTIVITY_MESSAGE_LIMIT:
            # Any other long strings: truncate
            stripped_data[key] = preview(value, ACTIVITY_MESSAGE_LIMIT)
        elif isinstance(value, dict):
            # Nested objects: include summary, not full content
            serialized = json.dumps(value, default=str)
            if len(serialized) > ACTIVITY_MESSAGE_LIMIT:
                stripped_data[key] = {
                    "_preview": f"[Object: {len(value)} keys]",
                    "_size": len(serialized),
                }
            else:
                stripped_data[key] = value
        elif isinstance(value, list):
            if key in {"results", "sources", "citations"}:
                # Keep the list structure but truncate nested strings to protect activity payload size
                stripped_list = []
                for item in value:
                    if isinstance(item, dict):
                        stripped_item = {}
                        for k, v in item.items():
                            if isinstance(v, str) and len(v) > ACTIVITY_MESSAGE_LIMIT:
                                stripped_item[k] = preview(v, ACTIVITY_MESSAGE_LIMIT)
                            else:
                                stripped_item[k] = v
                        stripped_list.append(stripped_item)
                    elif isinstance(item, str) and len(item) > ACTIVITY_MESSAGE_LIMIT:
                        stripped_list.append(preview(item, ACTIVITY_MESSAGE_LIMIT))
                    else:
                        stripped_list.append(item)
                stripped_data[key] = stripped_list
            elif len(value) > 5:
                stripped_data[key] = {
                    "_preview": f"[Array: {len(value)} items]",
                    "_count": len(value),
                }
            else:
                stripped_data[key] = value
        else:
            stripped_data[key] = value

    result["data"] = stripped_data
    return result


POLL_INTERVAL_SECONDS = 1.0
HEARTBEAT_SECONDS = 15.0
UNKNOWN_SESSION_GRACE_SECONDS = 30.0
TERMINAL_STATUSES = ("completed", "failed", "cancelled")
CLOSE_NORMAL = 1000
CLOSE_SESSION_NOT_FOUND = 4404


def _strip_state(state: dict) -> dict:
    """Never send full paper bodies over the socket."""
    stripped = {}
    for k, v in state.items():
        if k in LARGE_PAYLOAD_KEYS:
            continue
        if isinstance(v, str) and len(v) > ACTIVITY_MESSAGE_LIMIT:
            stripped[k] = preview(v, ACTIVITY_MESSAGE_LIMIT)
        else:
            stripped[k] = v
    return stripped


def _parse_since(raw: str | None) -> int:
    try:
        return max(0, int(raw or 0))
    except (TypeError, ValueError):
        return 0


@router.websocket("/ws/research/{session_id}")
async def research_websocket(websocket: WebSocket, session_id: str):
    """Live research updates with resumable delivery.

    Protocol:
    * Each ``agent_event`` carries ``seq`` (1-based position in the session's
      event log). Clients reconnect with ``?since=<last seq seen>`` and receive
      only newer events, so a reconnect never duplicates or loses events.
    * ``status`` is sent once on connect and then only when it changes.
    * ``heartbeat`` is sent when nothing else was sent for 15 s, which keeps
      idle proxies from dropping the connection during long LLM calls.
      Client ``{"type": "ping"}`` is answered with ``{"type": "pong"}``.
    * On a terminal status the server sends ``pipeline_complete`` and closes
      with 1000. An unknown session is closed with 4404 after a short grace
      period (the pipeline writes its first state a moment after creation).

    The socket is a notification channel only: the authoritative state is
    GET /api/research/{id}, which clients should re-read after reconnecting.
    """
    await websocket.accept()
    _connections.setdefault(session_id, []).append(websocket)
    sent_upto = _parse_since(websocket.query_params.get("since"))
    logger.info("ws_connected", session_id=session_id, since=sent_upto)

    session_mem = get_session_memory()
    loop = asyncio.get_running_loop()
    connected_at = loop.time()
    last_send = connected_at
    last_status_json: str | None = None
    closed = asyncio.Event()

    async def _receiver():
        try:
            while True:
                raw = await websocket.receive_text()
                try:
                    msg = json.loads(raw)
                except ValueError:
                    continue
                if isinstance(msg, dict) and msg.get("type") == "ping":
                    await websocket.send_json({"type": "pong"})
        except (WebSocketDisconnect, RuntimeError):
            pass
        finally:
            closed.set()

    receiver = asyncio.create_task(_receiver())

    try:
        while not closed.is_set():
            events = await session_mem.get_events(session_id, start=sent_upto)
            for offset, event in enumerate(events, start=1):
                await websocket.send_json(
                    {
                        "type": "agent_event",
                        "seq": sent_upto + offset,
                        "data": strip_event_for_activity(event),
                    }
                )
            if events:
                sent_upto += len(events)
                last_send = loop.time()

            state = await session_mem.get_state(session_id)
            if state:
                stripped_state = _strip_state(state)
                status_json = json.dumps(stripped_state, sort_keys=True, default=str)
                if status_json != last_status_json:
                    await websocket.send_json(
                        {"type": "status", "seq": sent_upto, "data": stripped_state}
                    )
                    last_status_json = status_json
                    last_send = loop.time()

                if state.get("status") in TERMINAL_STATUSES:
                    await websocket.send_json(
                        {"type": "pipeline_complete", "seq": sent_upto, "data": stripped_state}
                    )
                    await websocket.close(code=CLOSE_NORMAL)
                    break
            elif loop.time() - connected_at > UNKNOWN_SESSION_GRACE_SECONDS:
                await websocket.send_json({"type": "error", "data": {"code": "session_not_found"}})
                await websocket.close(code=CLOSE_SESSION_NOT_FOUND)
                break

            if loop.time() - last_send >= HEARTBEAT_SECONDS:
                await websocket.send_json({"type": "heartbeat", "seq": sent_upto})
                last_send = loop.time()

            try:
                await asyncio.wait_for(closed.wait(), timeout=POLL_INTERVAL_SECONDS)
            except asyncio.TimeoutError:
                pass

    except WebSocketDisconnect:
        logger.info("ws_disconnected", session_id=session_id)
    except Exception as e:
        logger.error("ws_error", session_id=session_id, error=str(e))
    finally:
        receiver.cancel()
        conns = _connections.get(session_id)
        if conns and websocket in conns:
            conns.remove(websocket)
            if not conns:
                _connections.pop(session_id, None)
