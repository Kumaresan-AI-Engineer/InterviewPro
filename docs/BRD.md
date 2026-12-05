# InterviewPro — Business Requirements Document

As of 2026-11-27

## 1. Overview

InterviewPro (InterviewIQ) is an internal portal that turns client interviews employees have already attended into a reviewed, searchable question bank used for preparation and mock interviews.

**Problem.** Knowledge from client interviews sits in individual ChatGPT chats and memory. New candidates for the same client start from zero, and the same questions get re-learned again and again.

**Business objectives**

1. Capture real interview questions from client companies with little effort from the developer who attended.
2. Keep quality high: AI extracts, but a human reviewer approves before anything is published.
3. Help employees prepare for a specific client and role with guides built from real history.
4. Let employees rehearse with mock interviews drawn from that history and get a score.
5. Give leads visibility into interview activity, topics and difficulty across clients.

## 2. Scope and user roles

Three roles share one organisation workspace; each role adds rights on top of the one before it.

| Role | Who | Can do |
| --- | --- | --- |
| Employee | Any developer | Browse companies and developers, search the Question Bank, submit interviews, use AI Preparation and Mock Interviews |
| Reviewer | Tech leads, interview coordinators | Everything an Employee can, plus edit, approve, reject, publish or unpublish questions and add companies and developers |
| Admin | Workspace owners | Everything a Reviewer can, plus delete companies and manage members and roles |

**In scope:** login (password and ERP/SSO), client companies, developer profiles, interview submission and AI extraction, review and publishing, Question Bank and search, AI Preparation, Mock Interviews, Analytics, Settings.

**Out of scope (current release):** password-reset email delivery, live LLM extraction in demo mode, and multi-replica rate limiting.

## 3. Business process flow

Knowledge moves one way: a developer submits, AI extracts, a reviewer approves, and only then can employees explore, prepare and practise.

```mermaid
flowchart LR
    A[Developer submits<br/>link, paste or upload] --> B[AI extraction<br/>questions and answers]
    B --> C{Readable?}
    C -- no --> D[Fallback<br/>paste or upload text]
    D -- retry --> B
    C -- yes --> E[Reviewer review<br/>edit, approve or reject]
    E -- approved --> F[(Published in<br/>Question Bank)]
    E -- rejected --> X[Not published]
    F --> G[Explore and search<br/>companies, graph, bank]
    F --> H[AI Preparation<br/>company and role guide]
    F --> I[Mock interview<br/>answer and get a score]
    F --> J[Analytics<br/>activity and topic trends]
```

**Step by step**

1. Developer attends a client interview and later submits the ChatGPT conversation about it.
2. The AI pipeline ingests the text and extracts questions, answers, topics, rounds and difficulty, showing live progress.
3. Results land as pending. A reviewer edits, approves, rejects or publishes each question.
4. Published questions appear in the Question Bank, the company graph and search.
5. Employees use them to build preparation guides and run scored mock interviews.
6. Analytics shows activity and topic trends to leads.

### 3.1 Application flow (all modules)

```mermaid
flowchart TD
    Start([User opens InterviewPro]) --> Login{Sign-in method}
    Login -- Email and password --> Auth[Validate credentials]
    Login -- ERP / SSO --> SSO[OAuth2 / OIDC callback] --> Auth
    Login -- New user --> Reg[Register] --> Auth
    Auth --> Dash[Dashboard]

    Dash --> Explore
    Dash --> Contribute
    Dash --> Prepare
    Dash --> Insights[Analytics<br/>volume, topics, difficulty]
    Dash --> Settings

    subgraph Explore
        C1[Client Companies] --> C2[Company developer graph]
        C2 --> C3[Developer: View Questions]
        C3 --> C4[Pick interview attempt] --> C5[Pick round] --> C6[Question with original<br/>and AI-improved answer]
        D1[Developers] --> D2[Profile and interview history]
        Q1[Question Bank] --> Q2[Filter or semantic search] --> Q3[Question detail] --> Q4[Bookmark]
    end

    subgraph Contribute
        S1[Submit Interview:<br/>share link, paste or upload] --> S2[Extraction job<br/>live progress]
        S2 --> S3{Source readable?}
        S3 -- no --> S4[Retry or replace source] --> S2
        S3 -- yes --> S5[Extracted questions<br/>status: pending]
        S5 --> S6{Reviewer decision}
        S6 -- edit and approve / publish --> S7[(Published in Question Bank)]
        S6 -- reject --> S8[Rejected]
    end

    subgraph Prepare
        P1[AI Preparation:<br/>select company and role] --> P2[Guide from published history]
        P2 --> P3[Mark done, add notes, bookmark]
        M1[Mock Interview setup:<br/>company, role, difficulty, round] --> M2[Answer questions]
        M2 --> M3[Complete] --> M4[Score and results] --> M5[Mock history]
    end

    subgraph Settings
        T1[Profile, security, appearance]
        T2[Admin: members and roles]
        T3[Workspace and AI status]
    end

    S7 -.feeds.-> Q1
    S7 -.feeds.-> C2
    S7 -.feeds.-> P2
    S7 -.feeds.-> M1
```

### 3.2 Question review status flow

```mermaid
stateDiagram-v2
    [*] --> pending: AI extraction
    pending --> needs_review: reviewer flags
    pending --> approved: approve
    pending --> rejected: reject
    needs_review --> approved: approve
    needs_review --> rejected: reject
    approved --> published: publish
    pending --> published: publish
    published --> approved: unpublish
    published --> [*]: visible to all employees
```

Only `reported` questions (actually asked in the interview) can be published; ChatGPT-generated `practice` questions are blocked.

## 4. Functional requirements

| ID | Module | Requirement | Role |
| --- | --- | --- | --- |
| FR-01 | Authentication | Log in with email and password, or through ERP/SSO (OAuth2/OIDC); register; forgot password | All |
| FR-02 | Dashboard | Show a summary of recent activity, companies and questions | All |
| FR-03 | Client Companies | List, view, add and edit client companies; delete is Admin only | Reviewer, Admin |
| FR-04 | Company graph | Show an interactive graph of developers who interviewed at a company; hover a developer to view their questions | All |
| FR-05 | Developers | List developer profiles and their interview history (attempts, rounds) | All |
| FR-06 | Submit Interview | Submit a ChatGPT conversation as a public share link, pasted text or an uploaded file | All |
| FR-07 | AI extraction | Extract questions, answers, topics, rounds, difficulty and follow-ups; show live job progress; allow retry or replacing the source if a link cannot be read | System |
| FR-08 | Review and publish | Review extracted questions; edit, approve, reject, publish or unpublish; bulk review | Reviewer |
| FR-09 | Question Bank | Browse published questions with filters (company, topic, difficulty, round, role, coding); view original and AI-improved answers; bookmark | All |
| FR-10 | Search | Semantic plus keyword search across questions | All |
| FR-11 | AI Preparation | Build a guide for a chosen company and role from published history; track completed questions and notes | All |
| FR-12 | Mock Interviews | Start a mock for a company, role, difficulty and round; answer questions; get a score on completion; view history | All |
| FR-13 | Analytics | Show overview charts of interview volume, topics and difficulty | All |
| FR-14 | Settings | Edit profile, security and appearance; Admin manages members and roles; view workspace and AI status | All / Admin |

**Key business rules**

- Nothing is auto-published. AI output lands as pending or needs review until a reviewer acts.
- Only questions reported as actually asked can be published. ChatGPT-generated practice questions are blocked from publishing.
- The developer's original answer is never overwritten; the AI-improved answer is stored separately.
- Near-duplicate questions link to one canonical question, but every occurrence is kept.
- A mock interview never asks the same canonical question twice, and tops up from the wider organisation bank when a company has too few questions.
- Every record belongs to one organisation; users only see their organisation's data.

## 5. Non-functional requirements and open questions

| Area | Requirement |
| --- | --- |
| Security | Role-based access (Employee, Reviewer, Admin); JWT re-validated against the stored user; login brute-force limiter |
| Data isolation | Every record carries an organisation id, enforced in one repository layer |
| Safe link fetching | Only public chatgpt.com share links; host allow-list, no off-site redirects, size and time limits |
| Transparency | Demo mode is labelled wherever results show (rule-based extraction and scoring, not an LLM) |
| Pluggable AI | LLM provider switchable between demo, OpenAI and Anthropic; embeddings between demo and OpenAI |
| Scalability | MongoDB for storage; Redis and Celery workers run extraction jobs in the background |

**Tech stack:** Next.js 16 and React 19 frontend; FastAPI, MongoDB, Redis, Celery and LangGraph backend; Docker Compose for deployment.

**Assumptions**

- Developers are willing to share their interview ChatGPT conversations.
- Reviewers have time to approve submissions so the bank stays current.

**Open questions**

- [ ] Which LLM provider will production use, and who owns the API cost?
- [ ] When will password-reset email delivery be wired up?
- [ ] Which ERP/SSO identity provider will be configured?
- [ ] Is a target turnaround needed for reviewers to publish a submission?
