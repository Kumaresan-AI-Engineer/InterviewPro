# InterviewIQ (InterviewPro) — Complete Business Requirements Document and Architecture

As of 2026-12-05 · Covers every tab in the application: the interview-intelligence modules and the Resume Intelligence modules (Search Resume, Enhance Resume).

## 1. Purpose and summary

InterviewIQ is an internal portal with two products in one workspace.

1. **Interview Intelligence.** Developers who attended client interviews submit their ChatGPT conversation. An AI pipeline extracts the real questions and answers, a reviewer approves them, and everyone else can explore, search, prepare and run scored mock interviews from that knowledge.
2. **Resume Intelligence.** Recruiters and employees upload resumes, search them by candidate name or job description (JD), see a transparent match score and skill gap, and generate a JD-tailored resume. The tailored resume is built from the candidate's own facts and confirmed skills, previewed against the original, revised, approved, and downloaded as PDF or DOCX.

**Problems solved**

- Interview knowledge is trapped in personal chats; the next candidate for the same client starts from zero.
- Matching resumes to JDs and rewriting them by hand is slow, and AI rewriting tends to invent facts.

**Business objectives**

1. Capture real interview questions from client companies with little effort.
2. Keep quality high: AI extracts and rewrites, humans approve; nothing is auto-published and no facts are invented.
3. Prepare employees for a specific client and role from real history.
4. Let employees rehearse with scored mock interviews.
5. Find the right resume for a JD quickly and explain why it matched.
6. Produce a JD-aligned resume (AI profile, skills by topic, projects) that the candidate has confirmed is true.
7. Give leads visibility into interview activity, topics and difficulty.

## 2. Roles

| Role | Who | Rights |
| --- | --- | --- |
| Employee | Any developer or recruiter | Browse, search, submit interviews, prepare, mock interviews, upload and enhance **their own** resumes |
| Reviewer | Tech leads, coordinators | Employee rights, plus review and publish questions, add companies and developers, and see **all** resumes |
| Admin | Workspace owners | Reviewer rights, plus delete companies and developers, manage members and roles, set the organisation-wide AI key |

Every record belongs to one organisation. A user sees only their organisation's data.

## 3. The application at a glance — all tabs

| Group | Tab | One-line purpose |
| --- | --- | --- |
| Explore | Dashboard | Summary of activity, topics, frequent questions, companies and recent submissions |
| Explore | Client Companies | Browse clients; interactive graph of developers, attempts and rounds |
| Explore | Developers | Developer profiles and full interview history |
| Explore | Question Bank | Filter and semantic search over published questions with original and improved answers |
| Contribute | Submit Interview | 4-step wizard to submit a ChatGPT conversation; live AI extraction; review and publish |
| Prepare | AI Preparation | Company and role study guide, tracker, bookmarks, notes |
| Prepare | Mock Interviews | Scored practice interviews from real questions |
| Resume | Search Resume | Upload resumes; search by name or JD; ranked results, skill gap, instant draft |
| Resume | Enhance Resume | Confirm skills, run the Update agent, preview, diff, revise, approve, download |
| Insights | Analytics | Charts of interview volume, topics, difficulty, companies, roles |
| Workspace | Settings | Profile, appearance, security, members, workspace and AI status, AI key |
| (public) | Login, Register, Forgot password, SSO callback | Authentication, with an animated 3D login |

## 4. Architecture

### 4.1 System architecture

![System architecture](diagrams/architecture.png)

| Layer | Technology | Responsibility |
| --- | --- | --- |
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind v4, shadcn/ui, TanStack Query, React Flow, Recharts, Framer Motion, Three.js (login) | All screens; JWT sent as a bearer header; authorised downloads fetched as blobs |
| API | FastAPI, Pydantic v2, `/api/v1` | Modules per tab, role checks, validation, audit log, CORS (exposes `Content-Disposition` so file names survive) |
| Interview AI | LangGraph pipeline, provider abstraction (Demo, OpenAI-compatible, Anthropic), embeddings (hash demo or OpenAI) | Extraction, classification, duplicate detection, mock grading |
| Resume AI | LangGraph search graph and Update graph; agents for intent, JD analysis, matching, enhancement, validation | Search, scoring, rewrite, validation, render |
| Search stack | Qdrant vectors (bge-small embeddings), BM25, Reciprocal Rank Fusion, cross-encoder rerank (bge-reranker) | Hybrid retrieval of resume chunks |
| Data | MongoDB (records, audit), Qdrant (chunk vectors), MinIO/S3 (files), local disk fallback | Persistence; an in-memory Mongo-compatible store is used in demo mode |
| Background | Redis broker and Celery worker | Extraction jobs; falls back to in-process when Redis, Mongo or a worker is missing |
| Deployment | Docker Compose (`run.bat`): web, API, worker, Redis, MinIO, Qdrant, Mongo | One-command start; `run-local.bat` runs without Docker |

**Backend structure.** `core/` (config, DB, JWT security, org-scoped repository, secrets), `ai/` (ingest, taxonomy, heuristics, providers, embeddings, pipeline, dispatch, resolver), `modules/` (auth, users, companies, developers, interviews, submissions, questions, search, preparation, mock_interviews, analytics, system, ai_settings, resumes), `seed/` (demo data).

### 4.2 Application flow (all tabs)

![Application flow](diagrams/app_flow.png)

### 4.3 Question review status flow

```mermaid
stateDiagram-v2
    [*] --> pending: AI extraction
    pending --> needs_review: low confidence or flagged
    pending --> approved: approve
    pending --> rejected: reject
    needs_review --> approved: approve
    needs_review --> rejected: reject
    approved --> published: publish
    published --> approved: unpublish
```

### 4.4 Resume version status

`original` (the uploaded file, never modified) → `instant` draft (quick re-ordering of the resume's own content, watermarked "DRAFT - INSTANT VERSION") → JD-enhanced `draft` → `revision_requested` (loops back to a new draft) → `approved` (indexed into Qdrant and used by search from then on).

## 5. Feature specification by tab

### 5.1 Authentication (public pages)

- **Login:** email and password, "Remember me" (12 h token, or 14 days when ticked), "Continue with ERP / SSO", demo accounts panel, session-expired notice.
- **Animated login:** a 3D tunnel of the product's own UI cards, a character that reacts to scrolling, clicking and the sign-in form, and a frosted login panel with a 3D tilt and spinning cube.
- **Register:** name, work email, password of at least 8 characters. Always creates an Employee. Can be disabled by configuration. Duplicate email is rejected.
- **Forgot password:** **stub.** It always returns a generic message and sends no email.
- **SSO (OAuth2/OIDC):** works when the `SSO_*` settings are supplied; new users are created as Employees; disabled accounts are refused.
- **Protection:** a login limiter (6 failures per IP and email in 5 minutes returns HTTP 429), hashed passwords, and a JWT that is re-validated against the stored user and organisation.

### 5.2 Dashboard

- Greeting with "Submit" and "AI Preparation" shortcuts.
- Four stat cards: companies, developers, interview attempts, extracted questions, with 30-day deltas and sparklines.
- Cards: 12-month activity chart (links to Analytics), topic distribution, top frequent questions, popular companies, recent developer activity, recent submissions with status pills.
- Employees see only their own submissions; counts exclude unpublished questions.

### 5.3 Client Companies

- **List:** search by name or industry; industry filter; sorting (recent activity, most questions, developers, attempts, name); grid or list; pagination; empty state.
- **Add company (Reviewer):** name, industry, HQ, size, website, description, brand colour. Duplicate names are rejected.
- **Detail:** stats (developers, attempts, questions, last interview), topic and difficulty breakdown. Edit is Reviewer; delete is Admin.
- **Delete rule:** refused if the company has interview records, unless forced, which cascades to its questions, rounds and sessions.
- **Interactive graph:** Company → developers → attempts → rounds (with question counts), hover cards, and a list alternative. Non-reviewers see counts for published questions only.

### 5.4 Developers

- **List:** search by name, role or skill; filters by company and skill; sorting; cards with interview, company and question counts.
- **Add developer (Reviewer):** name, email, designation, years, up to 20 skills, bio, location. A developer can edit their own profile.
- **Delete (Admin):** refused if interview records exist.
- **Detail:** stats, top topics, recent activity, "companies attended" selector.
- **Interview history:** each attempt with role, date, level, status, rounds and per-round questions; the original ChatGPT link or text, a copy-link control, and "Generated by ChatGPT as practice" and "demo seed data" tags.

### 5.5 Question Bank

- **Search:** debounced box with a Keyword or Semantic toggle; a badge shows the mode actually used.
- **Filters:** company, topics (with counts), difficulty, round type, job role, developer, coding only, bookmarked only. Reviewers also filter by review status and kind (reported or practice). Sorting by relevance, recent, frequent or difficulty. A "frequent questions" strip.
- **Question card:** original and AI-improved answers shown separately with copy buttons, follow-ups, occurrence counts, bookmark, copy link, and practice and demo tags.
- **Detail sheet:** all occurrences across companies and developers, and up to 5 similar questions.
- **Reviewer actions:** approve, reject, publish, unpublish, restore, edit, and bulk review of up to 200 at once.
- **Rules:** keyword search needs all terms for 1–2 words, or at least half for longer queries. Semantic score is 0.7 cosine plus 0.3 keyword, falling back to keyword when stored vectors do not match the current embedder. Practice questions can never be published. Publishing needs an answer. Editing snapshots the extractor's output once and marks the question edited.

### 5.6 Submit Interview

- **Wizard:**
  1. Company (searchable).
  2. Details: role, date (not in the future), experience level, number of rounds (or detect automatically), outcome.
  3. Method: ChatGPT share link, pasted text with live preview and a sample-conversation loader, or file upload (TXT, JSON, PDF, MD).
  4. Review: consent checkbox required, with a Demo-mode banner when no LLM is configured.
- **Safety:** links must be `https` on chatgpt.com, www.chatgpt.com or chat.openai.com with a `/share/<id>` path. Redirects are followed manually (3 hops) and only to those hosts. HTML is capped at 3 MB, pasted text at 400,000 characters, uploads at the configured size (HTTP 413 or 415 on violation).
- **Processing view:** polls every 0.7 s and shows 8 stages. If a link cannot be read, a fallback panel offers "Paste the conversation instead". Retry works for failed or empty jobs. Discard deletes the attempt unless it is published.
- **Review page:** stat tiles (questions, rounds, topics, duplicates, needing review), filters including low-confidence, per-round lists with confidence meters, edit dialog, and Reviewer actions: approve, reject, publish, unpublish, bulk actions and "Publish all". Employees can view and discard their own jobs.
- **My submissions:** list with "Needs attention" and "No questions found" states.

### 5.7 AI Preparation

- Select a company and optional job role, with hints of roles seen at that client.
- Workspace tabs: **Topics and roadmap** (recommended order, estimated hours, High/Medium/Low priority, round mix), **Study questions** (frequent, coding and system-design questions with a "prepared" tick, personal note and bookmark), **Tracker** (progress and weak topics), **Bookmarks**, **My notes**.
- This is aggregation over published records, **not** LLM-generated, and the page says so.
- Rules: a role filter applies only if at least 6 matching questions exist, otherwise it falls back to company-wide data. Priority High at 15% share or more, Medium at 7% or more. Weak topics blend completion with mock-interview scores.

### 5.8 Mock Interviews

- **Setup:** company, role, difficulty (Easy, Medium, Hard, Mixed), round type, 1–15 questions, and a "what to expect" panel.
- **Room:** question navigator, progress, per-answer save, finish confirmation, reference answers hidden until finish.
- **Results:** score out of 100 with four dimensions (each 0–10), weak topics, how to improve, per-question comparison with the reference answer, "Retake with same settings".
- **History:** in-progress and completed mocks with delete.
- **Rules:** one question per canonical question, from the company's published bank, topped up from other companies when short. Mocks are private to the user. Scoring uses an LLM when configured, with a keyword-and-structure heuristic fallback per answer. Skipped answers score 0.

### 5.9 Search Resume

- **Upload resume:** PDF or DOCX. The parser extracts name, headline, contact, sections (summary, responsibilities, skills, education, certifications), roles and "Project Name:" blocks, skills and years of experience. Upload shows streamed progress.
- **Search:** by candidate name, a free-text request ("Find Selva's resume"), or a JD pasted or uploaded (PDF, DOCX, TXT). The Intent agent decides which. Duplicate names ask the user to pick the candidate. A score threshold separates weak matches, shown under "Below threshold".
- **Search pipeline** (see diagram): JD analysis, dense retrieval from Qdrant, BM25, Reciprocal Rank Fusion, cross-encoder rerank, Matching agent, then a transparent score.
- **Score:** skills 40%, experience 25%, responsibilities 20%, keywords 15%. Education is shown but never scored. Skills and keywords are exact-match arithmetic; experience and responsibilities come from the Matching agent when an LLM is configured, with a heuristic fallback. The result says which was used.
- **Result card:** score, breakdown with reasons, strengths, gaps, matched and missing skills, matched keywords, years required vs held, original file download.
- **Skill-gap check:** lists the JD skills a resume does not show, in clean display names with generic words removed.
- **Instant draft:** one click re-orders the resume's own content by JD relevance (no new facts), adds keyword suggestions, and downloads a watermarked PDF. DOCX is available in the draft list.
- **Saved JDs and Drafts list:** reuse earlier JDs; see and download previous drafts.
- **Visibility:** Employees see only resumes they uploaded; Reviewers and Admins see all. A missing and a not-yours resume return the same answer.

![Resume search pipeline](diagrams/resume_search.png)

### 5.10 Enhance Resume (the Update agent)

- **Inputs:** a resume (uploaded now or chosen from the list), a JD (paste or upload), a template, and enhancement options (tailor, improve summary, optimise skills, enhance experience; "Skills section only" mode).
- **Confirm skills:** after the skill-gap panel, the candidate ticks the skills they have truly used and may choose the projects each applies to. These confirmed skills are user-provided facts, up to 80, and are the only way new skills enter the resume.
- **Update agent** (LangGraph: enhance → validate → render, up to 3 attempts): a complete AI-focused rewrite of the summary, responsibilities, skills and projects toward the JD. Confirmed skills go under proper topic lines such as "AI Profile", "Backend", "Databases" or "Cloud", never "Other" or "Additional". Projects keep the reference layout (name, role, description, responsibilities, technologies) and render last. JD keywords are highlighted only in the summary and responsibilities.
- **Validation (no invented facts):** employers, dates, education, and numbers must come from the original; the summary or headline must use a confirmed skill; failed drafts are retried, then fail with readable reasons.
- **Render:** HTML to PDF (Playwright) and DOCX, with an integrity check. Built-in templates plus uploaded DOCX or HTML templates (macros and embedded binaries are refused), with a per-user default.
- **Review:** live PDF preview, side-by-side diff against the original (added, removed and changed words), version history, and "Request revision" with free-text instructions, which produces a new draft.
- **Approve:** marks the draft approved and indexes it into Qdrant; later searches use the approved content. Approved-index jobs are idempotent and retry up to 3 times.
- **Download names:** `Name_Stack_YearsOfExperience+` (for example `Selva_Kumar_Python_8+.pdf`) for every download.
- **Never destructive:** the original upload and earlier drafts are never modified; Update always creates a new version.

![Resume enhance pipeline](diagrams/resume_enhance.png)

### 5.11 Analytics

- Filters: client company, from and to dates, presets (3, 6, 12 months, all time).
- Totals for questions, interviews, developers and companies.
- Charts, each with a chart or table toggle: activity timeline, difficulty, topics, round types, questions by company, top canonical questions (linked to the Question Bank), interviews by role, difficulty by topic.
- Uses published data only; no role restriction.

### 5.12 Settings

- **Profile:** name and designation (a name change also updates the linked developer profile). Email, organisation and role are read-only.
- **Appearance:** theme (light, dark, system) and sidebar default, stored in the browser.
- **Security and data:** information only.
- **Members (Admin):** search, change role, activate or deactivate. You cannot demote or disable yourself. All changes are audited.
- **Workspace and AI status:** database mode (persistent or in-memory demo), queue mode (Celery or in-process), effective LLM provider, embeddings, SSO state.
- **AI provider key:** base URL, model and API key, saved for "Just me" or, for Admins, "Whole organisation". The key is encrypted (Fernet), write-only (only a masked hint is shown), and tested with one small call that maps 401, 403, 404 and 429 to friendly messages. Resolution order: personal, then organisation, then server environment.
- **Shell features:** notifications from the audit log, a Cmd-K command palette searching companies, developers and questions, and breadcrumbs.

## 6. Interview AI pipeline

Extraction runs as a LangGraph: ingest → normalize → analyze → extract questions → match answers → classify topics → classify difficulty → classify rounds → detect duplicates → validate → (human review when anything is flagged) → persist → embeddings.

- **Ingest** accepts share links, ChatGPT JSON exports, `User:`/`Assistant:` transcripts and PDFs; scanned PDFs are rejected.
- **Original answers are never replaced** by the improved answer.
- **Topics** come from a 17-item taxonomy; low-confidence items (under 0.65) or reported questions with no answer are flagged `needs_review`.
- **Duplicates:** an embedding similarity of 0.84 or more reuses the canonical question. Every occurrence is kept.
- **Practice vs reported:** questions ChatGPT generated are marked practice and can never be published.
- **Dispatch:** Celery when enabled, Mongo is persistent, Redis answers and a worker answers a ping; otherwise in-process. The mode is stored on each job and shown in Settings.
- **Providers:** Demo (rule-based, deterministic, clearly labelled), OpenAI-compatible, Anthropic.
- **Demo data:** a synthetic organisation, 8 fictional companies, 15 developers, 41 attempts, about 365 published questions, plus one pending submission. Password for all demo accounts is `Demo@12345`.

## 7. Business rules (summary)

1. Nothing is auto-published; a reviewer acts on every question.
2. Only questions actually asked can be published.
3. Original answers and original resumes are never overwritten.
4. A mock interview never repeats a canonical question.
5. Resume rewriting adds only skills the candidate confirmed; employers, dates, education and numbers must match the original.
6. Employees see only published questions and their own resumes, submissions and mocks.
7. Every query is organisation-scoped in one repository layer; sensitive actions are audited.

## 8. Non-functional requirements

| Area | Requirement and status |
| --- | --- |
| Security | Role-based access; JWT re-validated against the stored user; hashed passwords; encrypted AI keys; SSRF-safe link fetching; macro-free templates; same answer for missing and not-yours resources |
| Transparency | Demo mode labelled wherever results show; resume score says whether the LLM or heuristic scored it |
| Pluggable AI | LLM: demo, OpenAI-compatible, Anthropic. Embeddings: demo hash or OpenAI for interviews; bge-small for resumes |
| Scalability | MongoDB, Redis and Celery, Qdrant and MinIO; stateless API behind the web app |
| Testing | Backend pytest suites for API, infrastructure, resumes and the resume workflow |
| Usability | Responsive layout, dark mode, command palette, empty states, accessible download names |

## 9. Status: what is done and what remains

**Complete and working**

- All eleven tabs above, including the resume search and the Update agent, with the review, diff, approve and index loop.
- Role-based access, organisation isolation, audit log, demo mode and seed data.
- AI-focused resume rewrite with confirmed skills, topic-grouped skills, reference project layout, and proper download names.
- Animated 3D login.

**Partial or stub (remaining work)**

| Item | State | What is needed |
| --- | --- | --- |
| Forgot password | Stub: no email is sent | Wire an email provider and a reset-token flow |
| SSO | Works only with `SSO_*` settings; state is held in memory | Configure the identity provider; store state in Redis for multi-node |
| Saved AI key (Settings) | Used by the resume module only | Route interview extraction and mock scoring through the saved key as well |
| Saved key base URL | Only an http(s) pattern check | Add an allow-list or SSRF guard |
| Login rate limit | In-process, single node | Move to Redis for multi-replica |
| Interview-question semantic search | In-process cosine over stored vectors | Move to a vector database for large banks |
| DOCX download | Uses the older project layout | Match the reference project layout used by PDF |
| Mock interview timer | Not verified in code | Confirm or add an optional timer |
| Documentation | This document and the diagrams are current | Keep in step with future changes; the older `docs/BRD.md` predates the resume modules |
| Unused code | `lookbook-login.tsx` is no longer used by the login page | Remove when no longer wanted |

**Open questions**

- [ ] Which LLM provider will production use, and who owns the API cost?
- [ ] Which ERP/SSO identity provider will be configured, and when is password-reset email wanted?
- [ ] Is a target turnaround needed for reviewers to publish submissions?
- [ ] Should resume visibility for Employees widen (for example team-level)?

## 10. Running and operating

- `run.bat` builds and starts the whole stack in Docker; `stop.bat` stops it. Web at port 3000, API docs at 8001 `/docs`, MinIO console at 9001, Qdrant dashboard at 6333.
- `run-local.bat` starts the API, a worker and the web app without Docker. With nothing else installed the API falls back to an in-memory store, seeds demo data and runs jobs in-process.
- Settings → Workspace and AI status shows exactly which services are active.

## 11. Companion files

- `docs/diagrams/architecture.png`, `app_flow.png`, `resume_search.png`, `resume_enhance.png` (sources in the matching `.mmd` files).
- `docs/BRD.md` (interview modules, earlier version) and `Resume-Agentic-AI(DOCS)/` (resume BRD, build prompt and mock-ups).
