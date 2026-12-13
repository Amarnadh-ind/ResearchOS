"""
Citation verification.

Enforces RULE-2 (no source = no citation) and RULE-3 (no hallucinated
references) in code rather than in prompts:

* A citation is kept only if its URL matches a source the pipeline actually
  retrieved in this session.
* Title, URL and any bibliographic metadata are taken from the retrieved
  source record, never from model output. Model-supplied authors, DOIs,
  venues or years are discarded unless the source record carries them.
* The final reference list is rendered from verified citations only, so a
  later agent (writer, IEEE formatter) cannot introduce references.
"""

from __future__ import annotations

import re
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

_TRACKING_PARAMS = re.compile(r"^(utm_[a-z]+|fbclid|gclid|mc_cid|mc_eid|ref|ref_src)$", re.I)
_MARKER = re.compile(r"\[(\d+(?:\s*[,–-]\s*\d+)*)\]")


def normalize_url(url: str | None) -> str:
    """Canonical form used only for matching (never shown to users)."""
    if not url or not isinstance(url, str):
        return ""
    url = url.strip().rstrip(".,;)")
    try:
        parts = urlsplit(url)
    except ValueError:
        return ""
    if parts.scheme.lower() not in ("http", "https") or not parts.netloc:
        return ""
    host = parts.netloc.lower()
    if host.startswith("www."):
        host = host[4:]
    path = parts.path.rstrip("/") or ""
    query = urlencode(
        [
            (k, v)
            for k, v in parse_qsl(parts.query, keep_blank_values=True)
            if not _TRACKING_PARAMS.match(k)
        ]
    )
    # Scheme is ignored for matching: http and https of the same page are one source.
    return urlunsplit(("", host, path, query, ""))


def _source_index(sources: list[dict], documents: list[dict] | None = None) -> dict[str, dict]:
    """Map normalized URL -> best metadata record from retrieved sources/documents."""
    index: dict[str, dict] = {}
    for rec in list(sources or []) + list(documents or []):
        if not isinstance(rec, dict):
            continue
        raw_url = rec.get("url") or rec.get("source_url")
        key = normalize_url(raw_url)
        if not key:
            continue
        merged = index.setdefault(key, {"url": raw_url})
        for field in ("title", "author", "authors", "publication_date", "site_name", "doi"):
            value = rec.get(field)
            if field == "title" and _junk_title(value):
                continue  # e.g. PDFs whose metadata title is "Untitled Document"
            if value and not merged.get(field):
                merged[field] = value
    return index


def _junk_title(title) -> bool:
    t = (str(title or "")).strip().lower()
    return (
        not t
        or t.startswith(("http://", "https://", "www."))
        or t in {"untitled", "untitled document", "document", "pdf", "home", "index"}
        or t.startswith("microsoft word -")
    )


def _year(value) -> int | None:
    if isinstance(value, int) and 1000 < value < 3000:
        return value
    m = re.search(r"\b(1[89]\d{2}|20\d{2})\b", str(value or ""))
    return int(m.group(1)) if m else None


def format_ieee_web_reference(key: str, meta: dict) -> str:
    """IEEE-style online reference built only from retrieved metadata."""
    parts = []
    authors = meta.get("authors")
    if isinstance(authors, list) and authors:
        parts.append(", ".join(str(a) for a in authors if a))
    elif meta.get("author"):
        parts.append(str(meta["author"]))
    title = (meta.get("title") or "").strip() or meta["url"]
    parts.append(f"“{title},”")
    if meta.get("site_name"):
        parts.append(f"{meta['site_name']},")
    year = _year(meta.get("publication_date"))
    if year:
        parts.append(f"{year}.")
    parts.append(f"[Online]. Available: {meta['url']}")
    return f"{key} " + " ".join(parts)


def verify_citations(
    citations: list[dict],
    sources: list[dict],
    documents: list[dict] | None = None,
) -> tuple[list[dict], list[dict], dict[str, str]]:
    """Keep only citations that resolve to a retrieved source.

    Returns (verified, rejected, key_remap) where key_remap maps the model's
    original key (e.g. "[7]") to the new sequential key (e.g. "[2]").
    """
    index = _source_index(sources, documents)
    verified: list[dict] = []
    rejected: list[dict] = []
    key_remap: dict[str, str] = {}
    seen: dict[str, str] = {}

    for cit in citations or []:
        if not isinstance(cit, dict):
            rejected.append({"citation": cit, "reason": "not_an_object"})
            continue
        url = cit.get("url") or cit.get("source_url") or ""
        if not url and "Available:" in (cit.get("ieee_format") or ""):
            m = re.search(r"Available:\s*(https?://\S+)", cit["ieee_format"])
            url = m.group(1) if m else ""
        norm = normalize_url(url)
        old_key = str(cit.get("key") or "")
        if not norm or norm not in index:
            rejected.append({"citation": cit, "reason": "url_not_in_retrieved_sources"})
            continue
        if norm in seen:  # duplicate source: point the old key at the first entry
            if old_key:
                key_remap[old_key] = seen[norm]
            continue

        meta = index[norm]
        new_key = f"[{len(verified) + 1}]"
        seen[norm] = new_key
        if old_key:
            key_remap[old_key] = new_key
        authors = (
            meta.get("authors")
            if isinstance(meta.get("authors"), list)
            else ([meta["author"]] if meta.get("author") else [])
        )
        verified.append(
            {
                "key": new_key,
                "ieee_format": format_ieee_web_reference(new_key, meta),
                "authors": authors,
                "title": (meta.get("title") or "").strip() or meta["url"],
                "publication": meta.get("site_name"),
                "year": _year(meta.get("publication_date")),
                "doi": meta.get("doi"),
                "url": meta["url"],
                "verified": True,
                "verification": "url_matches_retrieved_source",
            }
        )
    return verified, rejected, key_remap


def citations_from_sources(sources: list[dict], documents: list[dict] | None = None) -> list[dict]:
    """Deterministic citations, one per retrieved source (used when the LLM step fails)."""
    index = _source_index(sources, documents)
    fake_llm_output = [{"url": meta["url"]} for meta in index.values()]
    verified, _, _ = verify_citations(fake_llm_output, sources, documents)
    return verified


def remap_markers(text: str, key_remap: dict[str, str]) -> str:
    """Rewrite in-text markers like [7] to their verified keys like [2]."""
    if not text or not key_remap:
        return text

    def _sub(m: re.Match) -> str:
        whole = m.group(0)
        return key_remap.get(whole, whole)

    return re.sub(r"\[\d+\]", _sub, text)


def strip_unresolved_markers(sections: list[dict], n_references: int) -> int:
    """Remove in-text markers that point past the reference list, e.g. [7] of 4.

    A dangling marker claims a source that does not exist. Ranges and lists
    are trimmed to their valid members ("[2, 9]" -> "[2]"). Returns how many
    numbers were removed.
    """
    removed = 0

    def _fix(m: re.Match) -> str:
        nonlocal removed
        kept = []
        for part in re.split(r"\s*,\s*", m.group(1)):
            bounds = [int(x) for x in re.split(r"\s*[\u2013-]\s*", part) if x.isdigit()]
            if not bounds or max(bounds) >= 1000 or max(bounds) - min(bounds) > 200:
                return m.group(0)  # not a citation (e.g. a year or year range)
            valid = [n for n in range(min(bounds), max(bounds) + 1) if 1 <= n <= n_references]
            removed += (max(bounds) - min(bounds) + 1) - len(valid)
            kept.extend(valid)
        if not kept:
            return ""
        return "[" + ", ".join(str(n) for n in sorted(set(kept))) + "]"

    def _clean(text: str) -> str:
        text = _MARKER.sub(_fix, text or "")
        return re.sub(r"[ \t]+([.,;:])", r"\1", text)  # no space left before punctuation

    for sec in sections or []:
        if "content" in sec:
            sec["content"] = _clean(sec.get("content", ""))
        for sub in sec.get("subsections", []) or []:
            sub["content"] = _clean(sub.get("content", ""))
    return removed


def unresolved_markers(sections: list[dict], n_references: int) -> list[int]:
    """In-text citation numbers that do not correspond to a reference entry."""
    bad: set[int] = set()

    def _scan(text: str):
        for m in _MARKER.finditer(text or ""):
            for part in re.split(r"\s*,\s*", m.group(1)):
                bounds = [int(x) for x in re.split(r"\s*[–-]\s*", part) if x.isdigit()]
                if not bounds:
                    continue
                lo, hi = min(bounds), max(bounds)
                if hi >= 1000 or hi - lo > 200:  # a year or year range, not a citation
                    continue
                for num in range(lo, hi + 1):
                    if not (1 <= num <= n_references):
                        bad.add(num)

    for sec in sections or []:
        _scan(sec.get("content", ""))
        for sub in sec.get("subsections", []) or []:
            _scan(sub.get("content", ""))
    return sorted(bad)
