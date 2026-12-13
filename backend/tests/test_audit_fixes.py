"""
Regression tests for the December 2026 audit fixes:

1. Citations must resolve to retrieved sources (no invented references).
2. The LLM layer fails closed and never sends one provider's key to another.
3. The raw-HTML sanitizer used for preview/PDF rendering is an allowlist.
4. Page validation reports skipped checks instead of invented scores.
5. The WebSocket stream is resumable: seq numbers, ?since=, no duplicates.
"""

import os
import sys

import httpx
import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from services.citation_verifier import (
    citations_from_sources,
    normalize_url,
    remap_markers,
    unresolved_markers,
    verify_citations,
)

SOURCES = [
    {"url": "https://www.example.org/a/", "title": "Real Source A", "site_name": "Example"},
    {
        "url": "https://example.org/b?utm_source=x",
        "title": "Real Source B",
        "publication_date": "2024-03-01",
    },
    {"url": "https://example.org/c", "title": "Real Source C"},
]


# ── 1. Citation verification ─────────────────────────────────────────────


def test_normalize_url_matches_cosmetic_variants():
    assert normalize_url("https://www.Example.org/a/") == normalize_url("http://example.org/a")
    assert normalize_url("https://example.org/b?utm_source=x") == normalize_url(
        "https://example.org/b"
    )
    assert normalize_url("javascript:alert(1)") == ""
    assert normalize_url("file:///etc/passwd") == ""


def test_invented_citations_are_rejected():
    llm_output = [
        {"key": "[1]", "url": "https://example.org/a", "title": "Real Source A"},
        {
            "key": "[2]",
            "url": "https://ieeexplore.ieee.org/document/999999",
            "title": "A. Author, Empirical Studies",
            "doi": "10.1109/FAKE.2024.1",
        },
        {"key": "[3]", "title": "No URL at all"},
    ]
    verified, rejected, _ = verify_citations(llm_output, SOURCES)
    assert [c["url"] for c in verified] == ["https://www.example.org/a/"]
    assert len(rejected) == 2
    assert all(c["verified"] for c in verified)


def test_metadata_comes_from_source_not_model():
    """A model that swaps titles/URLs (observed in the audit run) cannot mislabel a source."""
    llm_output = [
        {
            "key": "[1]",
            "url": "https://example.org/b",
            "title": "Real Source A",
            "authors": ["J. Invented"],
            "year": 1999,
            "doi": "10.0/fake",
        },
    ]
    verified, _, _ = verify_citations(llm_output, SOURCES)
    c = verified[0]
    assert c["title"] == "Real Source B"
    assert c["authors"] == []
    assert c["doi"] is None
    assert c["year"] == 2024  # from the source's publication_date
    assert "J. Invented" not in c["ieee_format"]
    assert c["ieee_format"].startswith("[1] ")


def test_duplicates_collapse_and_keys_renumber():
    llm_output = [
        {"key": "[4]", "url": "https://example.org/c"},
        {"key": "[9]", "url": "https://example.org/c/"},
        {"key": "[7]", "url": "https://example.org/a"},
    ]
    verified, _, remap = verify_citations(llm_output, SOURCES)
    assert [c["key"] for c in verified] == ["[1]", "[2]"]
    assert remap == {"[4]": "[1]", "[9]": "[1]", "[7]": "[2]"}
    assert remap_markers("as shown [7] and [4], cf. [9]", remap) == "as shown [2] and [1], cf. [1]"


def test_fallback_citations_cover_each_source_once():
    cits = citations_from_sources(SOURCES, documents=[{"source_url": "https://example.org/c"}])
    assert len(cits) == 3
    assert {c["title"] for c in cits} == {"Real Source A", "Real Source B", "Real Source C"}


def test_unresolved_markers_detected():
    sections = [
        {
            "content": "Known [1], [2]. Unknown [7] and range [2-4].",
            "subsections": [{"content": "Also [25]."}],
        }
    ]
    assert unresolved_markers(sections, 2) == [3, 4, 7, 25]
    assert unresolved_markers(sections, 30) == []


# ── 2. LLM layer ─────────────────────────────────────────────────────────


@pytest.fixture
def fresh_llm(monkeypatch):
    from config.settings import get_settings
    from services.llm_manager import LLMManager
    from services.quota_tracker import reset_quota_tracker

    for var in (
        "GEMINI_API_KEY",
        "GEMMA_API_KEY",
        "OPENROUTER_API_KEY",
        "OPENAI_API_KEY",
        "GROK_API_KEY",
        "NEMOTRON_API_KEY",
        "MANUS_API_KEY",
        "MOCK_LLM",
        "LLM_PROVIDER",
    ):
        monkeypatch.delenv(var, raising=False)
    LLMManager._routing_pool = []
    LLMManager._discovered_gemini_models = []
    LLMManager._discovered_gemma_models = []
    LLMManager._discovered_other_models = []
    LLMManager._discovery_completed = False
    LLMManager._model_diagnostics = {}
    reset_quota_tracker()
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


def test_gemini_key_is_never_sent_to_other_providers(fresh_llm, monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "AIza-google-only")
    from config.settings import get_settings
    from services.llm_manager import LLMManager

    get_settings.cache_clear()
    mgr = LLMManager()
    assert mgr._api_key_for("gemini") == "AIza-google-only"
    assert mgr._api_key_for("gemma") == "AIza-google-only"  # same Google API
    for prov in ("openrouter", "openai", "grok", "nemotron", "manus"):
        assert mgr._api_key_for(prov) == "", prov


@pytest.mark.asyncio
async def test_mock_only_when_explicitly_enabled(fresh_llm, monkeypatch):
    from config.models import AgentRole
    from config.settings import get_settings
    from services.llm_manager import LLMManager, LLMUnavailableError, mock_mode_enabled

    mgr = LLMManager()
    assert not mock_mode_enabled()
    with pytest.raises(LLMUnavailableError):
        await mgr.generate(prompt="hello", role=AgentRole.PLANNER)

    monkeypatch.setenv("MOCK_LLM", "true")
    get_settings.cache_clear()
    mgr = LLMManager()
    assert mock_mode_enabled()
    out = await mgr.generate(prompt="hello", role=AgentRole.PLANNER)
    assert out


@pytest.mark.asyncio
async def test_diagnostics_does_not_claim_connection_without_evidence(fresh_llm):
    """Before the fix this reported api_connected=true and status 200 with no keys."""
    from api.routes.diagnostics import system_diagnostics
    from services.llm_manager import LLMManager
    from services.quota_tracker import get_quota_tracker

    get_quota_tracker().register_model("gemini-2.5-flash", "gemini", 10)
    LLMManager._routing_pool = ["gemini-2.5-flash"]
    LLMManager._discovery_completed = True  # no network in tests

    result = await system_diagnostics()
    assert result["api_connected"] is False
    assert result["connection_verified"] is False
    assert result["last_status_code"] != 200
    assert result["mock_mode"] is False

    # Positive evidence (a real successful call) is what flips it.
    LLMManager._model_diagnostics["gemini-2.5-flash"] = {"connected": True, "last_status": 200}
    result = await system_diagnostics()
    assert result["api_connected"] is True and result["last_status_code"] == 200


# ── 3. HTML sanitizer ────────────────────────────────────────────────────


@pytest.mark.parametrize(
    "payload,forbidden",
    [
        ('<div><iframe src="file:///etc/passwd"></iframe></div>', "<iframe"),
        ('<div><object data="http://169.254.169.254/"></object></div>', "<object"),
        ("<svg/onload=alert(1)>", "onload"),
        ("<div><img src=x onerror=alert(1)></div>", "<img"),
        ('<svg><foreignObject><iframe src="x"></iframe></foreignObject></svg>', "<foreignObject"),
        ('<div style="background:url(http://evil.test/x)">', "evil.test"),
        ('<svg><a href="javascript:alert(1)">x</a></svg>', "<a "),
        ('<text x="1" onclick="alert(1)">t</text>', "onclick"),
    ],
)
def test_raw_html_bypasses_are_neutralized(payload, forbidden):
    from services.pdf_generator import parse_markdown_to_html

    html = parse_markdown_to_html(payload)
    assert forbidden not in html


def test_generated_svg_figures_survive_sanitizer():
    from services.pdf_generator import parse_markdown_to_html

    svg = "\n".join(
        [
            '<div class="figure-container">',
            '<svg viewBox="0 0 400 200" xmlns="http://www.w3.org/2000/svg" width="100%">',
            "<defs>",
            '<marker id="arrow" markerWidth="10" markerHeight="7" refX="10" refY="3.5" orient="auto">',
            '<polygon points="0 0, 10 3.5, 0 7" fill="#333"/>',
            "</marker>",
            "</defs>",
            '<line x1="10" y1="10" x2="90" y2="10" stroke="#333" marker-end="url(#arrow)"/>',
            '<text x="50" y="30" text-anchor="middle" font-size="12">Latency &lt; 5 ms</text>',
            "</svg>",
            "</div>",
        ]
    )
    html = parse_markdown_to_html(svg)
    for needle in (
        'viewBox="0 0 400 200"',
        'marker-end="url(#arrow)"',
        "<polygon",
        "<marker",
        'text-anchor="middle"',
        "Latency &lt; 5 ms",
    ):
        assert needle in html, needle


# ── 4. Validation honesty ────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_fast_mode_validation_reports_skipped_checks(monkeypatch):
    monkeypatch.setenv("FAST_MODE", "true")
    monkeypatch.delenv("MOCK_LLM", raising=False)
    monkeypatch.delenv("LLM_PROVIDER", raising=False)
    from config.settings import get_settings

    get_settings.cache_clear()
    from graph.nodes import page_validation_node

    paper = {
        "title": "T",
        "abstract": "A",
        "sections": [{"heading": h, "content": "Body text [1].\n\nMore [9]."} for h in "ABC"],
        "references": ["[1] ref"],
    }
    out = await page_validation_node(
        {"final_paper": paper, "pages": 1, "target_word_count": 10, "topic": "x"}
    )
    v = out["validation"]
    assert v["relevance_score"] is None
    assert v["topic_relevance_passed"] is None
    assert "topic_relevance" in v["checks_skipped"]
    assert v["unresolved_citation_markers"] == [9]
    assert v["validation_passed"] is False
    assert v["generation_mode"] == "live"
    get_settings.cache_clear()


@pytest.mark.asyncio
async def test_mock_generated_paper_is_labelled_and_never_passes(monkeypatch):
    monkeypatch.setenv("FAST_MODE", "true")
    monkeypatch.setenv("MOCK_LLM", "true")
    from config.settings import get_settings

    get_settings.cache_clear()
    from graph.nodes import page_validation_node

    paper = {
        "title": "T",
        "abstract": "A",
        "sections": [{"heading": h, "content": "x [1]"} for h in "ABC"],
        "references": [f"[{i}] r" for i in range(1, 30)],
    }
    out = await page_validation_node({"final_paper": paper, "pages": 1, "target_word_count": 1})
    assert out["validation"]["generation_mode"] == "mock"
    assert out["validation"]["validation_passed"] is False
    assert "MOCK OUTPUT" in out["final_paper"]["disclaimer"]
    get_settings.cache_clear()


# ── 5. WebSocket protocol ────────────────────────────────────────────────


@pytest.fixture
def ws_app(monkeypatch):
    from fastapi import FastAPI

    import api.routes.ws as ws_module
    from memory.session import InMemorySessionBackend, get_session_memory

    mem = get_session_memory()
    mem._redis = InMemorySessionBackend()
    mem._using_fallback = True
    monkeypatch.setattr(ws_module, "POLL_INTERVAL_SECONDS", 0.05)
    app = FastAPI()
    app.include_router(ws_module.router)
    return app, mem, ws_module


def _drain(ws, until_type):
    seen = []
    while True:
        msg = ws.receive_json()
        seen.append(msg)
        if msg["type"] == until_type:
            return seen


def test_ws_resume_sends_only_new_events(ws_app):
    import asyncio

    from fastapi.testclient import TestClient

    app, mem, _ = ws_app
    sid = "sess-resume"

    async def seed():
        for i in range(1, 4):
            await mem.push_event(sid, {"agent": "search", "type": "progress", "data": {"i": i}})
        await mem.set_state(sid, {"status": "completed"})

    asyncio.run(seed())
    client = TestClient(app)

    with client.websocket_connect(f"/ws/research/{sid}") as ws:
        msgs = _drain(ws, "pipeline_complete")
    seqs = [m["seq"] for m in msgs if m["type"] == "agent_event"]
    assert seqs == [1, 2, 3]
    assert sum(1 for m in msgs if m["type"] == "status") == 1

    with client.websocket_connect(f"/ws/research/{sid}?since=2") as ws:
        msgs = _drain(ws, "pipeline_complete")
    assert [m["seq"] for m in msgs if m["type"] == "agent_event"] == [3]

    with client.websocket_connect(f"/ws/research/{sid}?since=bogus") as ws:
        msgs = _drain(ws, "pipeline_complete")
    assert [m["seq"] for m in msgs if m["type"] == "agent_event"] == [1, 2, 3]


def test_ws_unknown_session_closes_with_4404(ws_app, monkeypatch):
    from fastapi.testclient import TestClient
    from starlette.websockets import WebSocketDisconnect

    app, _, ws_module = ws_app
    monkeypatch.setattr(ws_module, "UNKNOWN_SESSION_GRACE_SECONDS", 0.1)
    client = TestClient(app)
    with client.websocket_connect("/ws/research/does-not-exist") as ws:
        msg = ws.receive_json()
        assert msg == {"type": "error", "data": {"code": "session_not_found"}}
        with pytest.raises(WebSocketDisconnect) as exc:
            ws.receive_json()
        assert exc.value.code == 4404


def test_ws_answers_ping(ws_app):
    import asyncio

    from fastapi.testclient import TestClient

    app, mem, _ = ws_app
    sid = "sess-ping"
    asyncio.run(mem.set_state(sid, {"status": "writing"}))
    client = TestClient(app)
    with client.websocket_connect(f"/ws/research/{sid}") as ws:
        first = ws.receive_json()
        assert first["type"] == "status"
        ws.send_json({"type": "ping"})
        assert ws.receive_json() == {"type": "pong"}


# Keep httpx imported for parity with other provider tests (used by fixtures elsewhere).
_ = httpx
