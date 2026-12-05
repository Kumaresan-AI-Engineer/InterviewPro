# Master Build Prompt — Agentic AI Resume Management & Job Matching Platform (v2.0, as built)

Act as a Senior AI Architect, Senior Python Engineer, and Senior Full-Stack Developer.

Build (or extend) the application described in the accompanying BRD (v2.0). The BRD is the source of truth. Work incrementally and inspect the existing repository before changing code. **This prompt now describes the system as it is built**; section 19 lists exactly what changed against the original v1.2 specification.

## 1. First action: inspect the existing project

Before implementation:
1. Inspect the frontend, backend, database layer, authentication, integrations, and the existing agent/LangGraph code (`app/ai/pipeline.py`, `app/modules/resumes/*`).
2. Reuse what exists. Do not create a second orchestration layer where a suitable one exists.
3. Report architecture, gaps, risks, API contracts, and a phased plan; wait for approval before large architectural changes.

## 2. Technology stack (as built)

- Frontend: Next.js (React), TypeScript, Tailwind CSS.
- Backend: Python, FastAPI, Pydantic.
- Database: **MongoDB** (the existing application database). *(v1.2 asked for PostgreSQL + SQLAlchemy + Alembic; not used.)*
- Agent orchestration: **LangGraph** — one flow for Search & Matching, one for Update/Enhancement.
- LLM: OpenAI-compatible API. The key, model, and base URL are entered in **Settings** (stored encrypted); `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL` remain the fallback. Do not hardcode secrets.
- Embeddings: **FastEmbed**, `BAAI/bge-small-en-v1.5` (local, no API call).
- Vector DB: **Qdrant** (server in Docker; embedded local mode when no server is configured).
- Reranker: `BAAI/bge-reranker-v2-m3` as the int8 ONNX build through FastEmbed (`BAAI/bge-reranker-v2-m3-int8`).
- Object storage: **MinIO** (private bucket; local-disk fallback). No AWS S3.
- Background jobs: **Celery + Redis**, used only when a worker answers a ping; otherwise jobs run in the API process.
- Parsing: pypdf and python-docx. PDF rendering: HTML/CSS + Playwright (Chromium). DOCX: python-docx (templates reproduced from the uploaded file). Keyword retrieval: BM25.
- Packaging: Docker Compose (web, api, worker, redis, minio, qdrant, optional mongo); `run.bat` / `stop.bat`; `run-local.bat` for a no-Docker developer setup.

## 3. Product behavior — one unified search

One search capability; `name` and `jd` are both optional but at least one is required. A "name" may be a sentence ("Find Selva's resume for this JD"); the Intent agent extracts the name.

### A. Name only
- Resolve the candidate by exact, normalized, prefix, then tightly controlled fuzzy matching in MongoDB. **Never use embeddings for identity.**
- Duplicate names return a "pick one" list.
- Show the resume with Download. No score and no threshold.

### B. JD only
- JD Analysis agent structures the JD when it is saved.
- Retrieve over the whole repository (Qdrant dense + BM25 → RRF), rerank, score the shortlist, show resumes ≥ the threshold (default 50%, configurable) and a separate "below threshold" list so Instant can still be offered.

### C. Name + JD
- Resolve the candidate first, then score that candidate against the JD and show the breakdown even when below the threshold.

Identity confidence and JD compatibility are separate measures and are never blended.

## 4. Matching engine

- **Chunking**: section-aware and hierarchical (summary, responsibilities, skills, education, certifications; one chunk per role/project; unrelated roles never merged). Chunk text and metadata are stored in MongoDB; vectors in Qdrant. Chunk keys are deterministic so re-indexing is an idempotent upsert.
- **Retrieval**: Qdrant dense top 50 (access/owner filter applied *inside* Qdrant) + BM25 top 50 → Reciprocal Rank Fusion → one entry per chunk.
- **Reranking**: cross-encoder over the top **10** chunks, query truncated to 500 characters and each chunk to 600 (about 3 s on CPU; the unbounded version took 20–26 s). Reranking is independent of the embedding model.
- **Scoring** (configurable weights): technical skills **40%**, experience **25%**, responsibilities **20%**, keywords **15%**. **Education is shown, not scored.**
  - Skills and keywords: exact-match arithmetic.
  - Experience and responsibilities: the **Matching agent (LLM)** judges them with a short reason, strengths and gaps (heuristic fallback, clearly labelled).
- Cosine similarity, BM25 and reranker scores are used only to retrieve and order evidence — never shown as the compatibility percentage.
- Each result states whether the LLM or the heuristic produced the judgement (`scored_by`, `analysis_by`).

## 5. Instant draft (JD required)

- Instant needs a JD; the button is disabled without one.
- Built from the resume's **own parsed content**; the JD changes **order only**: JD-matching skills and JD-relevant bullets first (per line, so category headings and multi-line skill blocks keep their structure).
- The **Instant keyword agent (LLM)** picks technical JD keywords the resume lacks; they are appended to Skills (heuristic mode: a "Keywords:" line), stored on the version, and listed in the UI as *not found in the original resume — verify before sharing*. This is the only place content not in the source is added.
- Rendered in the selected template (or the user's default) as PDF and DOCX; the PDF downloads automatically; the panel offers DOCX and **View changes**.
- No banner inside the file; the "DRAFT - INSTANT VERSION" label stays on the version and in the UI. Drafts are listed under **Instant Drafts**.
- If the resume lacks a name, or both skills and experience, return what is missing instead of inventing content.

## 6. Update button: JD-based enhancement

The Update button is the explicit trigger. A JD alone never alters a resume.

1. Capture the resume (or a chosen source version), the JD, and the template; start a job (Celery worker if alive, else in-process).
2. **Enhancement agent** returns `headline`, `summary`, per-role `bullets`, and `projects`. Rules enforced in the prompt **and** in code:
   - **Nothing is removed**: all summary paragraphs are kept (not shortened to < 85% of the source length), and each role/project returns **one bullet per source line**.
   - **Skills and each project's "Technologies:" line are never written by the model**: they are the source's own items, re-ordered in code so JD-relevant technologies come first.
   - **A project's technology is never swapped** (a Node.js project stays Node.js even if the JD wants Python). Job titles, employers and dates are untouched.
   - The **headline** is retargeted to the JD role when the resume supports it ("AI Engineer | 5+ years" → "Python Backend Developer | 5+ years"); it must be short, number-free and mention only technologies the resume contains. The resume's own "| 5+ years" part is kept.
   - The model is told which JD terms the resume lacks and must not mention them.
   - **Candidate-confirmed skills** (the only way a project's stack grows): before Update the UI shows the JD skills the resume lacks (`GET /resumes/{id}/skill-gap`); the candidate ticks what they have *really* used and picks where (Skills only / one project / every project). These are user-provided facts: they are added to Skills ("Additional (confirmed): …") and to the chosen project's `Technologies:` line, may be used in the headline, summary and bullets, and pass validation. Nothing the candidate did not confirm is ever added, and an existing technology is never replaced.
3. **Validation agent (code)** rejects unsupported skills/tools/numbers, removed content, an invalid headline, and bad files (empty DOCX, unreadable PDF, missing name, too many pages; a branded template may use up to 12). Up to **3 attempts**, with the problems fed back.
4. Save a **new draft version**; never overwrite the original or an Instant draft. Preview, compare, and PDF/DOCX download are available immediately.
5. The user may **request a revision** (a further version from the same source) or **approve**. Approval copies the files to the approved folder, supersedes the previous approved version, and queues an idempotent index job (3 retries) that embeds the approved version into Qdrant. Later searches score from the approved content.

## 7. Templates and document generation

- Built-ins: Modern, Professional, ATS-friendly. Any user can upload a DOCX or HTML template (max 10 MB; macros, scripts and embedded binaries are rejected). The default template is **per user**.
- A DOCX template is **reproduced from the file itself**: its profile (page size, asymmetric margins, fonts, colours, title/heading/body/bullet styles, numbering, letterhead image, **page-break structure** such as one topic per page) is extracted; DOCX output is built from the template file's own paragraphs and header; PDF output is HTML/CSS generated from the same profile with the letterhead repeated on every page (Playwright header template).
- The LLM produces content only; deterministic code controls layout. Validate files and prevent clipping, overflow, and broken page breaks.

## 8. Agents and flows (as built)

Search & Matching flow (LangGraph): `intent → resolve →(JD present and status ok)→ retrieve → rerank → match → finish`; name-only and unresolved names go straight to `finish`.
Update flow (LangGraph): `enhance → validate →(issues and attempts < 3)→ enhance`, `→ render → save`, or `fail`.

| Agent | Kind | Job |
|---|---|---|
| Intent | LLM | name from a request sentence |
| JD Analysis | LLM (heuristic fallback) | structured JD criteria when a JD is saved |
| Matching | LLM (heuristic fallback) | experience + responsibilities with reasons, strengths, gaps |
| Instant keyword | LLM | technical JD keywords for an Instant draft |
| Enhancement | LLM | summary, bullets, headline (no removal, no new facts) |
| Validation | code | facts, retention, headline, file integrity |
| Template/render, retrieval, scoring, storage, indexing, compare | code | deterministic services |

The LLM never decides routing, thresholds, or layout. Update requires an LLM; search degrades to labelled heuristics without one.

## 9. Storage and indexing

MinIO (private): `resumes/{candidate_id}/{resume_id}/original|drafts|enhanced|approved/…` and `templates/{id}/…`. MongoDB stores keys, metadata, versions, chunk text, JDs, jobs, templates, settings, and audit events. Qdrant payload: `org, candidate_id, resume_id, version_id, section_type, chunk_index, approval_status, owner_user_id, job_title, company, dates, text`. Point ids are deterministic. Files uploaded before MinIO was enabled are read from local disk and copied into MinIO on first access.

## 10. Background processing

Celery + Redis for Update and approved-version indexing. The API checks that a worker answers a ping before queuing; otherwise the job runs in the API process. Redelivered tasks are idempotent. A queued job nobody claims fails after 90 s with an actionable message. Status is long-polled (`/jobs/{id}/status?wait=25`). Indexing uses Celery only when `QDRANT_URL` points at a Qdrant server (embedded Qdrant is single-process).

## 11. API (as built)

`POST /resumes/upload[?stream=true]` (NDJSON progress), `GET /resumes`, `POST /jd/upload`, `POST /jd/analyze`, `GET /jd`, `GET /jd/{id}` (full text, shown in the JD box), `GET /resumes/{id}/skill-gap`, `POST /resumes/search`, `POST /resumes/{id}/instant-generate` (needs `jd_id`), `GET /resume-drafts`, `POST /resumes/{id}/enhance`, `POST /resumes/{id}/request-revision`, `POST /resumes/{id}/approve`, `GET /resumes/{id}/versions`, `GET …/versions/{vid}/download?format=`, `GET …/versions/{vid}/preview`, `GET …/versions/{vid}/diff`, `POST /resumes/{id}/reparse`, `GET /jobs/{id}/status`, `GET /indexing-jobs/{id}`, `GET|POST|PUT /templates…`, `GET|PUT|DELETE /settings/ai`, `POST /settings/ai/test`.

Every route authenticates the caller and enforces owner-level access (employees see only their uploads; someone else's resume returns 404). Downloads are streamed by an authorized endpoint; there is no public URL. **Every download is named `Name_Stack_Exp+`** (candidate name, stack, whole years), e.g. `Nitish_Bharadwaj_B_AI_5+.pdf`. For an **Instant draft the stack is the JD's role** (generic words such as Senior/Developer/Engineer and text in brackets removed: "Senior Python Developer (3-4 Years) - Remote" → `Nitish_Bharadwaj_B_Python_5+.pdf`); for the upload and Update versions it comes from the headline.

## 12. Frontend (as built)

- **Search resume**: tabs *Search & Match* and *Instant Drafts*; Search Candidates card (name, JD upload or paste, Instant template + Upload template, Search); Add a Resume card (drag & drop, **multi-select**, per-file stage and percentage bar); results with score breakdown, Details, Download, Update, Instant.
- **Instant Drafts**: list with JD, template, date, added keywords, View changes, PDF/DOCX, Update.
- **Enhance resume**: tabs *Upload & Configure*, *Generated Preview*, *Original Upload* (the uploaded PDF/DOCX itself), *What Changed* (Git-style diff). Upload a resume (with percentage) or pick one; paste/upload/saved JD; template; options; Update. Generated Preview has downloads, revision, approve, and version history.
- **Comparison view**: removed lines red (`-`), added lines green (`+`), re-worded lines show old and new with word-level highlights; unified or side-by-side; unchanged lines collapsed.
- **Settings → Workspace & AI**: AI provider key, model, base URL; "Just me" or "Whole organisation" (admins); Test connection; key is write-only and encrypted.

## 13. Security, quality, testing

- Authentication, role- and owner-level authorization, audit of view/download/update/approve/compare/settings events.
- Upload validation (type, size, content); template scanning; private MinIO bucket; **API keys encrypted at rest (Fernet; `SETTINGS_ENCRYPTION_KEY`, else derived from `JWT_SECRET`), never returned or logged**.
- `.env.example` without secrets; Docker Compose; unit, API, and live-service tests (backend: pytest; frontend: type-check + lint).
- Test: all search modes, duplicate names, threshold behaviour, downloads and naming, Instant (JD required, keywords, ordering), Update rules (no removal, no technology swap, headline, validation retries), comparison, template fidelity, progress stream, per-user scoping, key encryption and priority, worker detection and the stale-job fail-safe, MinIO read-through migration.

## 14. Required acceptance demo

A. Search "Selva" → download the existing resume (`Name_Stack_Exp+` file name).
B. Paste/upload a JD → candidates ≥ 50% with scores, reasons and downloads.
C. "Selva" + JD → that candidate's breakdown and download.
D. Instant on a result → PDF downloads automatically in the chosen template; DOCX, View changes, added keywords shown; draft appears under Instant Drafts.
E. Update → a separate version; all summary paragraphs and project lines kept; technologies not swapped; headline retargeted; preview and downloads.
F. What Changed → red/green/word-level diff against the upload; Original Upload tab shows the uploaded file.
G. Request a revision → a new version; approve → files in MinIO `approved/`, index job queued and completed.
H. Upload several resumes at once → per-file percentage; a bad file fails alone.
I. Enter the key in Settings → agents use it; it is never shown again.
J. `run.bat` starts the whole stack; with Redis up and no worker, Update still completes.
K. An employee cannot view, compare, or download another user's resume.

## 15. Working method

Implement in phases; after each phase run tests, inspect logs, verify integrations, and fix failures before continuing. Do not leave core functionality as TODOs or mock buttons; every download control must call a real authorized endpoint.

## 16. Retrieval acceptance checks

- Chunking preserves role/company/date context and keeps roles separate.
- Dense (Qdrant, filters inside Qdrant) and BM25 both run; RRF fuses and de-duplicates.
- The cross-encoder runs independently of the embedder, bounded to the top 10 truncated chunks.
- The final score is the explainable weighted score; no similarity value is shown as a percentage.
- Retrieval quality and latency are benchmarked on representative resumes/JDs before tuning thresholds.

## 17. Product rules — do not violate

- One shared repository and one unified search flow; identity and JD compatibility are separate.
- Matched resumes and Instant drafts are downloadable without Update or approval.
- Update never overwrites the source, never removes content, and never changes a project's technology, a job title, an employer, or a date.
- The LLM cannot add facts; deterministic code controls layout and the order of skills and technologies. The only content added without being in the source is the flagged JD keywords on an Instant draft.
- Keys are encrypted at rest and never returned or logged.

## 18. Two groups, two flows, shared state

- **Group 1 — Search & Matching** retrieves and evaluates; it never rewrites resumes. **Group 2 — Generation & Enhancement** creates Instant drafts and, only after Update, tailored versions; it never searches the repository or decides identity.
- JD Analysis is shared preprocessing. Group 1 hands resume IDs, evidence and scores to the UI; Group 2 starts from a chosen resume and JD. Existing resumes and Instant drafts are immediately downloadable; Update creates a separate version; approval promotes it and queues approved indexing.

## 19. What changed against the original spec (v1.2 → v2.0)

| Area | v1.2 | v2.0 as built |
|---|---|---|
| Orchestration | one central harness, two groups | two LangGraph flows; Instant is a plain endpoint; Celery only with a live worker |
| Database | PostgreSQL + SQLAlchemy + Alembic | MongoDB |
| Reranker | bge-reranker-v2-m3, top 20 | v2-m3 int8, top 10 truncated chunks (≈3 s vs 20–26 s) |
| Scoring | 40/25/20/10 education/5 keywords | 40/25/20/15 keywords; education shown only; LLM judges experience and responsibilities |
| Instant | basic draft when nothing matches; banner in file | needs a JD; JD ordering; flagged JD keywords; no banner in file; PDF auto-download; Instant Drafts tab |
| Update | improve summary, skill order, wording | never removes content; code-ordered skills/technologies; no technology swap; headline retargeting; stricter validation |
| Templates | built-ins + upload button | uploaded DOCX reproduced from the file (letterhead, numbering, margins, page structure); per-user default; HTML-based PDF |
| Review | preview and downloads | Git-style comparison; Original Upload shows the file itself |
| Downloads | original names | `Name_Stack_Exp+` |
| Upload | single file | multi-file with real percentage progress |
| AI credentials | `OPENAI_API_KEY` only | Settings (user/org), encrypted; env key as fallback |
| Jobs | Celery + Redis | worker-liveness check, in-process fallback, 90 s stale-job fail-safe, long-poll status |
| Packaging | Docker Compose for dev | `run.bat` builds and starts the whole stack; `stop.bat`; `run-local.bat` |

## 20. Known limitations

No single central harness; PostgreSQL/SQLAlchemy/Alembic not used; downloads are streamed (no presigned URLs); embedded Qdrant is single-process (approved indexing on Celery needs `QDRANT_URL`); scanned PDFs unsupported and the DOCX viewer approximates Word; interview-question features still use the environment LLM key; Instant's added keywords are flagged in the UI but not inside the document; role detection depends on the resume's format.
