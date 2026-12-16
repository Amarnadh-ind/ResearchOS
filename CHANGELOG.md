# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Interface redesign
- New "paper and ink" design: warm paper background, Newsreader for reading text, IBM Plex Sans and Mono for controls and numbers, navy for actions and a red-pencil colour for live state. Fonts are self-hosted, so builds no longer fetch from Google Fonts.
- Landing page explains what the tool does, how a paper gets made and what it can't do, shows whether the backend is awake, and offers example topics.
- Paper tab opens on the typeset IEEE preview, with a plain-text reading view and a "Save as PDF" button. The plain view shows figure captions instead of raw SVG markup.
- Progress rail, references list, sources, activity and log views restyled; all text is 11px or larger; emoji icons removed.
- Starting a run against a sleeping backend waits up to 100 s and shows a clear message on failure instead of silently returning to the start page.
- Fixed: the model-health badge called `localhost:8000` in production; the Diagnostics tab read provider data from the wrong key.
- Removed unused 3D background components, the fabricated demo run, and eight unused dependencies.
- Writer and copy-edit prompts now ask for plain, specific prose instead of targeting plagiarism and AI-detection scores.

### Fixed

- **No silent mock fallback.** When every LLM provider fails, the run now fails with
  `LLMUnavailableError` instead of producing canned text with invented references and
  statistics. Mock output requires `MOCK_LLM=true`, is labelled `generation_mode: mock`
  and never passes validation.
- **Citations resolve to retrieved sources.** The citation agent drops any citation whose
  URL was not retrieved; title and metadata come from the source record. The IEEE formatter
  can no longer introduce references. Unresolved in-text markers are reported.
- **Validation report is honest.** Fast mode no longer reports a hard-coded 95% relevance
  score; skipped checks are listed in `checks_skipped`.
- **Diagnostics** no longer report `api_connected: true` / status 200 without a successful call.
- **Security:** allowlist HTML sanitizer for preview/PDF (the previous blocklist let
  `<iframe src="file://...">` and `<svg/onload>` through); the PDF renderer blocks all requests
  except the page itself; a Gemini key is never sent to other providers; startup logs no
  longer print the first 12 characters of API keys.
- **WebSocket:** events carry `seq`, clients resume with `?since=`, status is sent only on change,
  heartbeats keep idle connections open, unknown sessions close with 4404, and the client
  retries indefinitely with jittered backoff and re-reads state over REST after reconnecting.
- Docker image no longer runs `uvicorn --reload`.

## [1.0.0] - 2026-07-26

### Added

- Initial production-ready release of ResearchOS
- 10 specialized AI agents: Planner, Search, Browser, Reader, Claims, Critic, Novelty, Citation, Writer, IEEE Formatter
- LangGraph StateGraph orchestration with checkpointing and recovery
- FastAPI backend with REST and WebSocket endpoints
- Next.js 15 frontend with TypeScript and Tailwind CSS
- Multi-provider LLM routing with auto-fallback (Gemini, Gemma, Nemotron, OpenRouter, OpenAI, Grok, Manus)
- Hybrid RAG retrieval (BM25 + vector embeddings with re-ranking)
- Neo4j knowledge graph for claim-source-concept traceability
- Playwright-powered browser automation for web scraping
- PyMuPDF and fpdf2 for PDF generation
- Docker Compose setup for local development
- Render deployment configuration (render.yaml)
- Comprehensive test suite with 30+ test files
- Ruff linting and formatting configuration
- Environment variable templates (.env.example) for backend and frontend
- MIT License