# Interview Intelligence Portal (InterviewIQ)

An internal portal where employees learn from the interviews their colleagues attended at client companies.
Developers submit ChatGPT conversations (share link, pasted text, or exported file); an AI workflow extracts the
real interview questions, answers, topics, rounds, difficulty and follow-ups; reviewers approve and publish them; everyone else
can then explore, search, prepare and run mock interviews against that knowledge.

```
frontend/   Next.js 16 (App Router) · React 19 · TypeScript · Tailwind v4 · shadcn/ui (Base UI) · Framer Motion · React Flow · Recharts · TanStack Query
backend/    FastAPI · Pydantic v2 · MongoDB (Motor) · Redis + Celery · LangGraph · LLM / embedding provider abstraction
docs/       UI conventions
```

## Run everything with one command (Docker)

`run.bat` builds and starts the whole stack in Docker: web (Next.js), API (FastAPI), Celery worker, Redis, MinIO and Qdrant - plus MongoDB if you have none on `localhost:27017`
(otherwise the containers use your existing MongoDB, so your data is kept). `stop.bat` stops it. The first run builds the images and downloads the AI models (a few minutes); after that it starts in seconds.

- Web http://localhost:3000 - API docs http://localhost:8001/docs - MinIO console http://localhost:9001 - Qdrant http://localhost:6333/dashboard
- AI key: enter it in **Settings → Workspace & AI → AI provider key** (key, model, base URL; "Just me" or, for admins, "Whole organisation"). It is stored **encrypted** (Fernet; set `SETTINGS_ENCRYPTION_KEY` in production, otherwise it is derived from `JWT_SECRET`), never shown again, and used by the agents ahead of the server environment. `OPENAI_API_KEY` / `OPENAI_BASE_URL` / `OPENAI_MODEL` in `backend/.env` remain the fallback.
- Files uploaded before MinIO was enabled are read from `backend/data` and copied into MinIO the first time they are opened.
- No Docker? `run-local.bat` starts the API, a Celery worker and the web app as local windows.

## Quick start (no Docker, no MongoDB, no Redis, no API keys needed)

Prerequisites: Node 20+, Python 3.11+.

```bash
# 1) API  → http://localhost:8001  (docs at /docs)
cd backend
python -m venv .venv
.venv\Scripts\activate            # macOS/Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env              # optional: defaults work
uvicorn app.main:app --reload --port 8001

# 2) Web  → http://localhost:3000
cd frontend
npm install
cp .env.example .env.local        # optional: defaults to http://localhost:8001/api/v1
npm run dev
```

With nothing else installed the API **falls back to an in-memory Mongo-compatible store, seeds synthetic demo data, and runs
extraction jobs in-process**. The UI shows a *Demo mode* notice and **Settings → Workspace & AI status** lists exactly what is
active. Data resets when the API restarts.

### Production-like stack (MongoDB + Redis + Celery)

```bash
cp backend/.env.example backend/.env      # set JWT_SECRET, ENVIRONMENT=production
docker compose up --build                  # mongo, redis, api, celery worker
```
When MongoDB **and** Redis are reachable the API persists to MongoDB and dispatches extraction to a Celery worker
(`celery -A app.ai.dispatch worker`). `REQUIRE_MONGODB=true` makes a missing database a hard failure instead of falling back.

## Demo credentials (password `Demo@12345`)

| Role | Email | Can do |
|---|---|---|
| Employee | `priya.nair@northwind.example` | browse, search, submit interviews, prepare, mock interviews |
| Reviewer | `rohan.iyer@northwind.example` | + edit / approve / reject / **publish** questions, add companies & developers |
| Admin | `ananya.rao@northwind.example` | + delete companies, manage members & roles |

**Seed data** (all synthetic and clearly flagged `seed-data` in the UI): 8 fictional client companies, 15 developers, 41 interview
attempts across 117 rounds, ~365 published questions in 17 categories with original and improved answers, plus one pending submission by
Priya awaiting review, bookmarks and preparation progress. Company and people names are fictional.

## The two core journeys

1. **Explore:** Login → Dashboard → Client Companies → company → interactive developer graph → hover a developer → *View Questions* →
   pick an interview attempt → pick a round → read each question with the original and the AI‑improved answer.
2. **Contribute:** Login → Submit Interview → (share link / paste / upload) → live extraction progress → AI extraction review →
   reviewer publishes → questions appear in the Question Bank, company graph and preparation guides.

## Architecture

**Backend (`backend/app`)**: `core/` (config, db, security, deps), `ai/` (taxonomy, schemas, ingestion, providers, embeddings, LangGraph
pipeline, dispatch), `modules/{auth,users,companies,developers,interviews,submissions,questions,search,preparation,mock_interviews,analytics,system}`,
`seed/`.

- **Tenancy:** every business document carries `organization_id`. All module code reads/writes through `OrgRepo`, which injects the
  organisation into every filter and insert, so isolation is enforced in one place (tested). JWTs are re-validated against the stored user.
- **MongoDB collections:** organizations, users, client_companies, developer_profiles, interview_sessions, interview_rounds,
  conversation_sources, extraction_jobs, interview_questions, canonical_questions, question_tags, preparation_progress, bookmarks,
  mock_interviews, mock_answers, audit_logs.
- **Extraction workflow (LangGraph):** ingest → normalize → analyze → extract_questions → match_answers → classify_topics →
  classify_difficulty → classify_rounds → detect_duplicates → validate → (human_review) → persist → embeddings. Each node updates the
  `extraction_jobs` record, so the UI shows real progress. Output is validated with Pydantic before persistence. **Nothing is ever
  auto‑published**: results land as `pending`/`needs_review` for a reviewer.
- **Answers:** the original answer is stored separately and never overwritten by the AI‑improved answer. Reviewer edits keep a snapshot of the
  extractor's output.
- **Reported vs practice:** questions the developer says were actually asked are `reported`; ChatGPT‑generated practice questions are
  `practice` and cannot be published as historical records (API returns 400). Mock interview questions are a third, separately labelled class.
- **Duplicates & semantic search:** each question gets an embedding; near‑duplicates link to a shared canonical question while every historical
  occurrence is kept. Search blends cosine similarity and keyword score; vectors are compared only with the same embedding model.
- **Provider abstraction:** `LLMProvider` (`demo`, `openai`, `anthropic`) and `Embedder` (`demo`, `openai`). Switch with `LLM_PROVIDER` /
  `EMBEDDING_PROVIDER`; the graph is unchanged.

### Honest demo mode
Without API keys:
- extraction is a **deterministic rule‑based parser of the actual conversation text** (not canned output, not an LLM). Jobs are labelled
  `demo-heuristic` and the UI says so wherever results are shown;
- embeddings are **hashed n‑gram vectors with a small domain-concept expansion** (a lexical approximation, not a neural model);
- mock‑interview scoring is a **transparent keyword/structure heuristic**, labelled as such;
- preparation guides are statistics over published historical records (not LLM output) and say so.

### ChatGPT share links
Only public `https://chatgpt.com/share/<id>` links are fetched (host allow‑list, no off‑site redirects, size/time limits). Share pages are
often not retrievable or readable (login walls, bot protection, changed page format). When that happens the job fails with a clear
message and the UI offers the paste / upload fallback. Access controls are never bypassed.

### ERP / SSO
Generic OAuth2/OIDC authorization‑code flow configured **only** through environment variables (`SSO_*`, see `backend/.env.example`).
No endpoints or credentials are bundled; until configured, "Continue with ERP / SSO" explains what to set.

## Testing & quality

```bash
cd backend && pytest -q && ruff check app tests     # 31 tests: API journeys, RBAC, tenant isolation, ingestion/SSRF guard, LLM-path parsing
cd frontend && npx tsc --noEmit && npm run lint && npm run build
# End-to-end (needs a FRESHLY started API on :8000 and the web app on :3000, e.g. `npm run build && npm start`):
cd frontend && npx playwright install chromium && npm run test:e2e
node scripts/shot.mjs /dashboard --w=390 --dark     # visual QA screenshot helper (writes frontend/.shots)
```

## Known limitations / production notes
- The in‑memory fallback is for demos; use MongoDB for real data. For large corpora, replace the in‑process cosine search with MongoDB Atlas
  `$vectorSearch` (the ranking function is isolated in `modules/search/service.py`).
- The login brute‑force limiter and SSO state store are in‑process; use Redis when running multiple API replicas.
- Password‑reset email delivery is not wired (the endpoint intentionally gives a non‑enumerating response).
- Live LLM extraction paths (`openai`, `anthropic`) are implemented against their public HTTP APIs but were not exercised here (no keys in this environment).

## Resume Intelligence (Search Resume / Enhance Resume)

- **Vector search:** every uploaded resume is chunked by section/role, embedded with FastEmbed (`BAAI/bge-small-en-v1.5`) and stored in **Qdrant**
  (embedded local mode in `backend/data/qdrant` by default; set `QDRANT_URL` to use a Qdrant server, e.g. `docker compose up qdrant`). Search = Qdrant dense + BM25 → RRF →
  cross-encoder rerank (`BAAI/bge-reranker-base`) → structured score (skills 40 / experience 25 / responsibilities 20 / keywords 15; education shown, not scored).
  The first upload/search downloads the models (~0.5 GB, cached).
- **Agents (OpenAI):** Intent, JD Analysis, Matching (experience + responsibilities), Instant keyword selection, and Enhancement/Validation for Update - orchestrated with LangGraph
  (`search_graph.py`, `enhance.py`). Set `LLM_PROVIDER=openai` and `OPENAI_API_KEY` in `backend/.env` and restart. Without a key, search falls back to heuristics (labelled `analysis_by` / `scored_by`);
  **Update needs the LLM**.
- **Reranker:** `BAAI/bge-reranker-v2-m3-int8` (the int8 build of bge-reranker-v2-m3, ~0.6 GB; ~1.7 s for 20 chunks on CPU). Set `RESUME_RERANKER_MODEL=BAAI/bge-reranker-v2-m3` for the full model; it falls back to `bge-reranker-base` if loading fails.
- **PDFs:** HTML/CSS rendered by Playwright/Chromium (`playwright install chromium` once; falls back to fpdf2 automatically). DOCX via python-docx.
- **Object storage (MinIO):** set `MINIO_ENDPOINT`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY` in `backend/.env` (private bucket `iip-resumes`, never public; downloads go through the authorised API). Empty = local disk.
- **Background jobs (Celery + Redis):** Update/revision and approved-version indexing run on Celery when Redis and a persistent MongoDB are reachable (start `celery -A app.ai.dispatch.celery_app worker --pool=solo -l info`; `--pool=solo` on Windows), otherwise in-process.
  Indexing uses Celery only when `QDRANT_URL` points at a Qdrant server (embedded local Qdrant is single-process).
- Original files live under `backend/data/resumes` when MinIO is not configured (gitignored). Custom templates (DOCX/HTML, max 10 MB) can be uploaded and set as your default.
