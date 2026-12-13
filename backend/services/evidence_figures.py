"""
Evidence-grounded figures.

Replaces the old template charts, which drew the same hard-coded numbers for
every paper on a topic. Here a chart is drawn only from numbers that occur in
the text of a source the pipeline retrieved:

1. Number-dense excerpts of each cited source are sent to the LLM, which
   proposes small datasets. Each point must carry the exact sentence it came
   from.
2. Every point is checked in code: its quote must occur in that source's text,
   and its value must occur in the quote. Points that fail are dropped; a
   figure needs at least 3 surviving points.
3. Each caption names the source reference, so a reader can check the data.

A conceptual flow diagram (no numbers) may also be added, labelled as such.
"""

from __future__ import annotations

import html
import re

import structlog

from config.models import AgentRole
from services.citation_verifier import normalize_url

logger = structlog.get_logger()

_NUM_RE = re.compile(r"-?\d[\d,]*(?:\.\d+)?")

FIGURE_SYSTEM = """You extract small, checkable datasets from source excerpts for charts in a research paper.

Rules:
- Use ONLY numbers that appear in the excerpts. Never estimate, convert, interpolate or invent.
- Every point must include "quote": a sentence or phrase copied EXACTLY from that source's excerpt that contains the number.
- All points in one figure come from ONE source and share ONE unit and meaning (e.g. route length in km by year).
- 3 to 8 points per figure. "bar" compares categories; "line" is a series over time with labels in time order.
- Prefer the most informative datasets for the topic. Return at most 3 figures.
- If the excerpts contain no suitable dataset, return {"figures": []}.
- Also propose "diagram": a conceptual flow of 3 to 6 short steps (max 4 words each) describing a process
  discussed in the excerpts, or null.

Return ONLY JSON:
{"figures": [{"title": "...", "type": "bar|line", "x_label": "...", "y_label": "... (unit)", "source": "[n]",
  "points": [{"label": "...", "value": 123.4, "quote": "..."}]}],
 "diagram": {"title": "...", "steps": ["...", "..."]} }"""


def _norm(text: str) -> str:
    text = re.sub(r"[*_`#|>\[\]()]", " ", text or "")
    return re.sub(r"\s+", " ", text).strip().lower()


def _numbers_in(text: str) -> list[float]:
    out = []
    for m in _NUM_RE.findall(text or ""):
        try:
            out.append(float(m.replace(",", "")))
        except ValueError:
            continue
    return out


def _value_in_quote(value: float, quote: str) -> bool:
    for n in _numbers_in(quote):
        if n == value or (n != 0 and abs(n - value) / abs(n) < 0.005):
            return True
    return False


def _excerpt(content: str, limit: int = 3500) -> str:
    """Keep the lines that carry numbers (where datasets live), up to `limit` chars."""
    lines = [ln.strip() for ln in (content or "").splitlines() if ln.strip()]
    numeric = [ln for ln in lines if len(_NUM_RE.findall(ln)) >= 2]
    picked, size = [], 0
    for ln in numeric or lines:
        if size + len(ln) > limit:
            break
        picked.append(ln)
        size += len(ln) + 1
    return "\n".join(picked)


def build_source_map(pages: list[dict], citations: list[dict]) -> dict[str, dict]:
    """Citation key -> {content, title, url} for sources that have retrieved text."""
    by_url = {}
    for p in pages or []:
        key = normalize_url(p.get("url") or p.get("source_url"))
        if key and p.get("content"):
            by_url[key] = p
    out = {}
    for c in citations or []:
        page = by_url.get(normalize_url(c.get("url")))
        if page and c.get("key"):
            out[c["key"]] = {
                "content": page.get("content", ""),
                "title": c.get("title") or page.get("title", ""),
                "url": c.get("url"),
            }
    return out


def validate_figures(raw: dict, sources: dict[str, dict]) -> tuple[list[dict], list[str]]:
    """Keep only figures whose points are verifiably quoted from their source."""
    kept, reasons = [], []
    for fig in (raw or {}).get("figures", []) or []:
        if not isinstance(fig, dict):
            continue
        key = str(fig.get("source", "")).strip()
        src = sources.get(key)
        if not src:
            reasons.append(f"{fig.get('title')!r}: source {key} not retrieved")
            continue
        haystack = _norm(src["content"])
        points, seen = [], set()
        for pt in fig.get("points", []) or []:
            try:
                value = float(pt.get("value"))
            except (TypeError, ValueError):
                continue
            label = str(pt.get("label", "")).strip()[:24]
            quote = str(pt.get("quote", ""))
            if not label or label in seen or value < 0:
                continue
            if len(_norm(quote)) < 8 or _norm(quote) not in haystack:
                continue
            if not _value_in_quote(value, quote):
                continue
            seen.add(label)
            points.append({"label": label, "value": value})
        if len(points) < 3:
            reasons.append(f"{fig.get('title')!r}: {len(points)} verifiable points")
            continue
        kept.append(
            {
                "title": str(fig.get("title", "")).strip()[:80] or "Data from source",
                "type": "line" if fig.get("type") == "line" else "bar",
                "x_label": str(fig.get("x_label", "")).strip()[:40],
                "y_label": str(fig.get("y_label", "")).strip()[:40] or "Value",
                "source": key,
                "source_title": src["title"],
                "points": points[:8],
            }
        )
    return kept, reasons


def render_figure_svg(fig: dict) -> str:
    from services.visual_generator import generate_bar_chart_svg, generate_line_chart_svg

    esc = html.escape
    labels = [esc(p["label"]) for p in fig["points"]]
    values = [p["value"] for p in fig["points"]]
    if fig["type"] == "line":
        return generate_line_chart_svg(
            title=esc(fig["title"]),
            x_labels=labels,
            series={esc(fig["y_label"]): values},
            xlabel=esc(fig["x_label"] or ""),
            ylabel=esc(fig["y_label"]),
        )
    return generate_bar_chart_svg(
        title=esc(fig["title"]), categories=labels, values=values, ylabel=esc(fig["y_label"])
    )


def _place(sections: list[dict], marker: str) -> int:
    preferred = ("RESULT", "FINDING", "ANALYSIS", "DISCUSSION", "PERFORMANCE", "COMPAR")
    cited = [i for i, s in enumerate(sections) if marker in (s.get("content") or "")]
    for i in cited:
        if any(k in (sections[i].get("heading") or "").upper() for k in preferred):
            return i
    if cited:
        return cited[0]
    for i, s in enumerate(sections):
        if any(k in (s.get("heading") or "").upper() for k in preferred):
            return i
    return len(sections) // 2


async def add_evidence_figures(paper: dict, topic: str, pages: list[dict], citations: list[dict]) -> dict:
    """Add verified data figures (and one labelled conceptual diagram) to the paper."""
    from services.llm import get_llm_client

    sections = paper.get("sections") or []
    sources = build_source_map(pages, citations)
    if not sections or not sources:
        paper["figures"] = []
        return paper

    blocks = []
    for key, src in list(sources.items())[:6]:
        ex = _excerpt(src["content"])
        if ex:
            blocks.append(f"Source {key}: {src['title']}\n{ex}")
    if not blocks:
        paper["figures"] = []
        return paper

    try:
        raw = await get_llm_client().complete_json(
            role=AgentRole.CLAIM_EXTRACTOR,
            system_prompt=FIGURE_SYSTEM,
            user_prompt=f"Topic: {topic}\n\n" + "\n\n---\n\n".join(blocks),
        )
    except Exception as e:  # figures are optional; never fail the paper for them
        logger.warning("evidence_figures_llm_failed", error=str(e)[:200])
        paper["figures"] = []
        return paper

    figures, reasons = validate_figures(raw, sources)
    logger.info("evidence_figures", proposed=len(raw.get("figures", []) or []), kept=len(figures),
                rejected=reasons[:5])

    manifest = []
    n = 0
    for fig in figures:
        svg = render_figure_svg(fig)
        if not svg:
            continue
        n += 1
        caption = (
            f"Fig. {n}. {html.escape(fig['title'])}. Data quoted from {fig['source']} "
            f"({html.escape(fig['source_title'][:90])})."
        )
        idx = _place(sections, fig["source"])
        sections[idx]["content"] = (sections[idx].get("content") or "") + (
            f'\n\n<div class="figure-container">\n{svg}\n'
            f'<div class="figure-caption">{caption}</div>\n</div>\n'
        )
        manifest.append({**fig, "number": n, "kind": "data"})

    diagram = (raw or {}).get("diagram") or {}
    steps = [str(s).strip()[:32] for s in (diagram.get("steps") or []) if str(s).strip()]
    if 3 <= len(steps) <= 6:
        from services.visual_generator import generate_architecture_svg

        svg = generate_architecture_svg(
            title=html.escape(str(diagram.get("title", "Process overview"))[:60]),
            blocks=[html.escape(s) for s in steps],
        )
        if svg:
            n += 1
            idx = len(sections) // 3
            sections[idx]["content"] = (sections[idx].get("content") or "") + (
                f'\n\n<div class="figure-container">\n{svg}\n'
                f'<div class="figure-caption">Fig. {n}. Conceptual overview: '
                f"{html.escape(str(diagram.get('title', 'process'))[:60])} (illustrative, not data).</div>\n</div>\n"
            )
            manifest.append({"number": n, "kind": "conceptual", "title": diagram.get("title"), "steps": steps})

    paper["sections"] = sections
    paper["figures"] = manifest
    return paper
