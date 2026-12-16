"""
Tests for the fixes found by running the live Render deployment:

- Firecrawl is called through its REST API (the SDK was never installed).
- Figures use only numbers verifiably quoted from retrieved sources.
- The humanizer cannot change citations or numbers, or drop figures.
- Long-form roles get long timeouts.
"""

import os
import sys
from unittest.mock import AsyncMock, MagicMock

import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

RAIL_TEXT = """# Indian Railways
Indian Railways operates a route length of 68,584 km as of 2023.
Passenger journeys were 8,439 million in 2018-19, 1,250 million in 2020-21 and 6,900 million in 2022-23.
Electrification reached 58% of the broad gauge network in 2020, 85% in 2022 and 94% in 2024.
"""
PAGES = [{"url": "https://example.org/rail", "title": "Rail facts", "content": RAIL_TEXT}]
CITES = [{"key": "[1]", "url": "https://example.org/rail", "title": "Rail facts", "verified": True}]


# ── Firecrawl REST ──────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_firecrawl_scrape_uses_rest_api(monkeypatch):
    monkeypatch.setenv("FIRECRAWL_API_KEY", "fc-test")
    from config.settings import get_settings

    get_settings.cache_clear()
    from services.firecrawl_service import FirecrawlService

    svc = FirecrawlService()
    resp = MagicMock(status_code=200)
    resp.json.return_value = {
        "success": True,
        "data": {
            "markdown": RAIL_TEXT * 3,
            "metadata": {"title": "Rail facts", "sourceURL": "https://example.org/rail?x=1",
                         "ogSiteName": "Example"},
        },
    }
    client = MagicMock()
    client.post = AsyncMock(return_value=resp)
    svc._http_client = client

    page = await svc._scrape_via_sdk("https://example.org/rail", 15000)
    url, = client.post.call_args.args
    assert url.endswith("/scrape")
    assert client.post.call_args.kwargs["json"]["url"] == "https://example.org/rail"
    assert page.url == "https://example.org/rail"  # the URL we asked for, so citations match
    assert page.title == "Rail facts" and page.site_name == "Example"
    assert page.word_count > 30
    get_settings.cache_clear()


@pytest.mark.asyncio
async def test_firecrawl_batch_keeps_successes(monkeypatch):
    from services.firecrawl_service import FirecrawlService

    svc = FirecrawlService()

    async def fake(url, timeout):
        if "bad" in url:
            raise RuntimeError("403")
        from schemas.agents import BrowsedPage

        return BrowsedPage(url=url, title="t", content="x " * 100, content_type="markdown",
                           word_count=100, extraction_quality=0.8)

    monkeypatch.setattr(svc, "_scrape_via_sdk", fake)
    pages = await svc._batch_scrape_via_sdk(["https://a.org", "https://bad.org", "https://c.org"], 1000)
    assert sorted(p.url for p in pages) == ["https://a.org", "https://c.org"]


# ── Evidence figures ────────────────────────────────────────────────────


def test_figure_points_must_be_quoted_from_source():
    from services.evidence_figures import build_source_map, validate_figures

    sources = build_source_map(PAGES, CITES)
    raw = {
        "figures": [
            {   # valid: every value is in a sentence of the source
                "title": "Broad gauge electrification", "type": "line", "y_label": "% electrified",
                "source": "[1]",
                "points": [
                    {"label": "2020", "value": 58, "quote": "Electrification reached 58% of the broad gauge network in 2020"},
                    {"label": "2022", "value": 85, "quote": "85% in 2022"},
                    {"label": "2024", "value": 94, "quote": "and 94% in 2024"},
                ],
            },
            {   # invented: numbers not in the source
                "title": "Average delay", "type": "bar", "source": "[1]",
                "points": [
                    {"label": "2019", "value": 145.2, "quote": "average delay of 145.2 minutes"},
                    {"label": "2020", "value": 120.4, "quote": "average delay of 120.4 minutes"},
                    {"label": "2021", "value": 102.1, "quote": "average delay of 102.1 minutes"},
                ],
            },
            {   # quote real, value altered
                "title": "Journeys", "type": "bar", "source": "[1]",
                "points": [
                    {"label": "2018-19", "value": 9000, "quote": "Passenger journeys were 8,439 million in 2018-19"},
                    {"label": "2020-21", "value": 1250, "quote": "1,250 million in 2020-21"},
                    {"label": "2022-23", "value": 6900, "quote": "6,900 million in 2022-23"},
                ],
            },
            {"title": "Unknown source", "source": "[7]", "points": []},
        ]
    }
    kept, reasons = validate_figures(raw, sources)
    assert [f["title"] for f in kept] == ["Broad gauge electrification"]
    assert [p["value"] for p in kept[0]["points"]] == [58, 85, 94]
    assert len(reasons) == 3


@pytest.mark.asyncio
async def test_add_evidence_figures_inserts_captioned_chart(monkeypatch):
    from services import evidence_figures as ef

    llm = MagicMock()
    llm.complete_json = AsyncMock(
        return_value={
            "figures": [{
                "title": "Passenger journeys", "type": "bar", "y_label": "million journeys",
                "source": "[1]",
                "points": [
                    {"label": "2018-19", "value": 8439, "quote": "Passenger journeys were 8,439 million in 2018-19"},
                    {"label": "2020-21", "value": 1250, "quote": "1,250 million in 2020-21"},
                    {"label": "2022-23", "value": 6900, "quote": "6,900 million in 2022-23"},
                ],
            }],
            "diagram": {"title": "Freight flow", "steps": ["Loading", "Line haul", "Unloading"]},
        }
    )
    monkeypatch.setattr("services.llm.get_llm_client", lambda: llm)
    paper = {"sections": [{"heading": "I. Introduction", "content": "Intro [1]."},
                          {"heading": "IV. Findings", "content": "Ridership fell [1]."},
                          {"heading": "V. Conclusion", "content": "End."}]}
    out = await ef.add_evidence_figures(paper, "Indian Railways", PAGES, CITES)
    findings = out["sections"][1]["content"]
    assert "<svg" in findings and "Data quoted from [1]" in findings
    assert [f["kind"] for f in out["figures"]] == ["data", "conceptual"]
    assert "illustrative, not data" in "".join(s["content"] for s in out["sections"])


# ── Humanizer guard ────────────────────────────────────────────────────


def test_humanizer_rejects_changed_facts():
    from agents.humanizer import _facts_preserved

    assert _facts_preserved("Route length is 68,584 km [1].", "The network spans 68584 km [1].")
    assert not _facts_preserved("Route length is 68,584 km [1].", "Route length is 70,000 km [1].")
    assert not _facts_preserved("A claim [1] and another [2].", "A claim and another [2].")


@pytest.mark.asyncio
async def test_humanizer_keeps_figures_and_original_on_bad_rewrite(monkeypatch):
    from agents.humanizer import HumanizerAgent

    fig = '<div class="figure-container">\n<svg><text>58</text></svg>\n<div class="figure-caption">Fig. 1.</div>\n</div>'
    text = f"Electrification reached 94% [1].\n\n{fig}"
    agent = HumanizerAgent()
    monkeypatch.setattr(agent, "_humanize_prose", AsyncMock(return_value="Electrification hit 99% [1].\n\n[[FIGURE_0]]"))
    out = await agent._humanize_section_text(text)
    assert "94% [1]" in out and "99%" not in out
    assert out.count('<div class="figure-container">') == 1


def test_long_roles_get_long_timeouts():
    from config.models import AgentRole
    from services.llm_manager import LLMManager

    mgr = LLMManager()
    assert mgr._timeout_for(AgentRole.WRITER) >= 120
    assert mgr._timeout_for(AgentRole.PLANNER) >= 30


def test_firecrawl_v1_base_url_is_upgraded_to_v2():
    from services.firecrawl_service import _v2_base

    assert _v2_base("https://api.firecrawl.dev/v1") == "https://api.firecrawl.dev/v2"
    assert _v2_base("https://api.firecrawl.dev/v1/") == "https://api.firecrawl.dev/v2"
    assert _v2_base("https://api.firecrawl.dev/v2") == "https://api.firecrawl.dev/v2"
    assert _v2_base("") == "https://api.firecrawl.dev/v2"


@pytest.mark.asyncio
async def test_firecrawl_retries_once_after_rate_limit(monkeypatch):
    from services import firecrawl_service as fs

    svc = fs.FirecrawlService()
    limited = MagicMock(status_code=429, headers={"retry-after": "1"})
    ok = MagicMock(status_code=200)
    ok.json.return_value = {"success": True, "data": {"markdown": RAIL_TEXT * 3, "metadata": {}}}
    client = MagicMock()
    client.post = AsyncMock(side_effect=[limited, ok])
    svc._http_client = client
    monkeypatch.setattr(fs.asyncio, "sleep", AsyncMock())
    page = await svc._scrape_via_sdk("https://example.org/rail", 15000)
    assert client.post.call_count == 2 and page.word_count > 30


def test_dangling_citation_markers_are_removed():
    from services.citation_verifier import strip_unresolved_markers, unresolved_markers

    secs = [{"heading": "A", "content": "Kept [2]. Gone [7]. Mixed [3, 9]. Range [4-6]. Years [1990-2024].",
             "subsections": [{"content": "Only bad [12]."}]}]
    removed = strip_unresolved_markers(secs, 4)
    assert secs[0]["content"] == "Kept [2]. Gone. Mixed [3]. Range [4]. Years [1990-2024]."
    assert secs[0]["subsections"][0]["content"] == "Only bad."
    assert removed == 5
    assert unresolved_markers(secs, 4) == []


def test_untitled_pdf_title_falls_back_to_better_title():
    from services.citation_verifier import verify_citations

    sources = [{"url": "https://iima.ac.in/x.pdf", "title": "Untitled Document"}]
    documents = [{"source_url": "https://iima.ac.in/x.pdf", "title": "Indian Railways: Restructuring Study"}]
    verified, _, _ = verify_citations([{"url": "https://iima.ac.in/x.pdf"}], sources, documents)
    assert verified[0]["title"] == "Indian Railways: Restructuring Study"


@pytest.mark.asyncio
async def test_fpdf_fallback_survives_unicode_without_ttf(monkeypatch, tmp_path):
    """The live failure: one box-drawing character aborted the whole PDF."""
    from services import pdf_generator as pg

    monkeypatch.setattr(pg, "_UNICODE_FONTS", ("/nonexistent/a.ttf", "/nonexistent/b.ttf"))
    html_path, pdf_path = tmp_path / "p.html", tmp_path / "p.pdf"
    html_path.write_text(
        '<h1 class="paper-title">EV — cycle ─ ≥ 61% ₹</h1>'
        '<h2 class="section-heading">I. INTRO</h2><p>Dash — box ─ “q” ह</p>'
        "<svg><text>99</text></svg>",
        encoding="utf-8",
    )
    await pg.PDFGenerator._render_pdf_fallback(str(html_path), str(pdf_path))
    assert pdf_path.stat().st_size > 500


def test_print_view_triggers_browser_print():
    import inspect

    from api.routes import research

    src = inspect.getsource(research.get_paper_preview)
    assert "window.print()" in src and "print: int = 0" in src


@pytest.mark.asyncio
async def test_formatter_gate_strips_dangling_markers_from_abstract(monkeypatch):
    """Live paper had [10] and [17] in the abstract with only 6 references."""
    from agents.ieee_formatter import IEEEFormatterAgent
    from graph import nodes

    class FakeFormatter(IEEEFormatterAgent):
        async def run(self, input_data, context=None):
            assert input_data["keywords"] == ["freight", "rail"]
            return {"status": "success", "data": {
                "title": "T", "abstract": "Costs rose [1, 10] and fell [17].",
                "conclusion": "Done [9].",
                "keywords": input_data["keywords"],
                "sections": [{"heading": "I. A", "content": "Fine [2]."}], "references": []}}

    monkeypatch.setattr(nodes, "IEEEFormatterAgent", FakeFormatter)
    state = {"prompt": "p", "visual_mode": "none", "keywords": ["freight", "rail"],
             "citations": [{"verified": True, "ieee_format": f"[{i}] r", "url": f"https://x/{i}"}
                           for i in (1, 2)]}
    out = await nodes.ieee_formatter_node(state)
    paper = out["final_paper"]
    assert paper["abstract"] == "Costs rose [1] and fell."
    assert paper["conclusion"] == "Done."
    assert paper["unresolved_citation_markers"] == []


def test_index_terms_line_is_omitted_without_keywords():
    from services.pdf_generator import keywords_html

    assert keywords_html("") == ""
    assert "Index Terms" in keywords_html("freight, rail")
