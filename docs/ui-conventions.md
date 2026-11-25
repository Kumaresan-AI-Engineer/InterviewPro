# UI conventions (read before writing any page)

Premium enterprise SaaS look: Linear / Vercel / Stripe *quality*, not copies. Light-first, deep-navy ink, indigo/violet accent, hairline borders, whisper shadows, generous spacing, subtle motion. Dark mode must look equally polished. Never ship a generic admin template, empty placeholder screen, or a button that does nothing.

## Stack facts (this is Next.js 16 + React 19 + Tailwind v4 + shadcn "base-nova" on **Base UI**, not Radix)
- All pages are client components (`"use client"`). Read dynamic route ids with `useParams()` / `useSearchParams()` from `next/navigation`. **Any component using `useSearchParams` must be wrapped in `<Suspense>`** (split page into an inner component + default export wrapper).
- Base UI uses a **`render` prop, not `asChild`**: `<Button render={<Link href="/x" />}>Go</Button>`, `<DropdownMenuTrigger render={<Button variant="ghost" />}>…</DropdownMenuTrigger>`, `<TooltipTrigger render={<button/>}>`. Dropdown items use `onClick` (not `onSelect`). `Tabs` take `value`/`onValueChange`.
- **Do not use `ui/select.tsx`** (shows raw values). Use `NativeSelect` from `components/common/controls.tsx` for dropdown filters.
- shadcn components live in `src/components/ui/*` (button, input, textarea, label, checkbox, switch, badge, skeleton, avatar, progress, popover, tabs, tooltip, dialog, alert-dialog, dropdown-menu, sheet, separator, scroll-area, collapsible). Button sizes: `xs, sm, default(h-8), lg(h-9), icon-xs, icon-sm, icon, icon-lg`. For forms prefer h-9/h-10 controls (see login page `inputCls`).
- Icons: `lucide-react` only; keep them purposeful. Animations: `framer-motion` (subtle; 150–300ms; respect reduced motion via CSS already in globals). Charts: `recharts`. Graph: `@xyflow/react` (import `@xyflow/react/dist/style.css` in the component).
- Toasts: `import { toast } from "sonner"` for success/error feedback on every mutation. Confirm destructive actions with `ConfirmDialog`.
- Data: TanStack Query. API helper `src/lib/api.ts` (`get/post/put/patch/del/upload`), shared types in `src/lib/types.ts`, shared hooks in `src/lib/queries.ts`, `useBookmark` in `src/lib/mutations.ts`. Auth store `src/lib/auth.ts` (`useAuth`, `canReview(role)`).
- Breadcrumbs: pages with dynamic names call `useCrumbs([{label:"Client Companies",href:"/companies"},{label:company.name}])` from `src/lib/crumbs.ts` (pass `undefined` while loading).

## Design tokens & helpers (already defined in `src/app/globals.css`)
- Colours via Tailwind tokens: `bg-background bg-card bg-muted bg-accent text-foreground text-muted-foreground border-border text-primary bg-primary text-success text-warning text-destructive`, charts `var(--chart-1..6)`. **Never hard-code hex for UI chrome** (only data colours like a company's `color`).
- Utility classes: `.surface` (card), `.surface-hover` (lift on hover), `.eyebrow` (small caps label), `.gradient-text`, `.bg-aurora`, `.bg-dots`, `.skeleton`, `.no-scrollbar`. Radius: cards `rounded-2xl`, controls `rounded-lg`, chips `rounded-md`.
- Typography: Geist. Page title `text-[1.65rem] font-semibold` (already in `PageHeader`). Body 14px. Use `text-muted-foreground` for secondary text, `tabular-nums` for numbers.
- Page chrome: wrap every page in `<Page>` and start with `<PageHeader eyebrow title description actions/>` (`components/common/page.tsx`). Also there: `SectionCard`, `EmptyState`, `ErrorState`, `Skeleton`, `CardGridSkeleton`.
- Identity: `CompanyLogo`, `DevAvatar`, `AvatarStack` (`components/common/identity.tsx`). Badges: `TopicBadge, DifficultyBadge, StatusBadge, ReviewBadge, KindBadge, ConfidenceMeter, ModeBadge, Pill` (`components/common/badges.tsx`). Controls: `SearchInput, NativeSelect, Segmented, ConfirmDialog, CopyButton, FilterChip, Field, useDebounced` (`components/common/controls.tsx`).
- **`QuestionCard`** (`components/questions/question-card.tsx`) is THE way to render a question (expand/collapse, original vs AI-improved answer side by side, bookmark, copy, share link, source reference, follow-ups, practice-vs-reported distinction). Props: `q, label, defaultOpen, showContext, showReview, highlight, actions`.

## Every data screen needs all five states
Loading (skeletons shaped like the content), error (`ErrorState` with retry), empty (`EmptyState` with a useful CTA), populated, and success feedback (toast) after mutations. Responsive: design mobile-first; check 390px, 768px, 1440px; no horizontal page scroll; tap targets ≥ 36px; tables become card lists on mobile.

## Honesty rules (non-negotiable)
- Never claim real AI processing when the backend reports demo mode (`job.mode === "demo-heuristic"` or `system.llm.demo_mode`). Show a `ModeBadge` / disclosure wherever extraction or evaluation output is shown.
- Never replace an original answer with the AI-improved one; always show them distinctly labelled.
- Reported interview questions vs ChatGPT-generated practice questions vs mock-interview questions must be visibly distinct (`KindBadge`, mock "practice – not a recorded interview question" labelling).
- ChatGPT share links may be inaccessible; always offer the paste/upload fallback. Never bypass access controls.

## Backend API (FastAPI, base `http://localhost:8000/api/v1`, JWT bearer; interactive docs at `http://localhost:8000/docs`; source in `backend/app/modules/*/router.py`)
Roles: `admin` > `reviewer` > `employee`. Reviewers/admins may add companies, edit/approve/reject/publish questions, submit on behalf of others. Employees only see **published** reported questions (+ their own submissions' review pages).
Demo logins (password `Demo@12345`): `priya.nair@northwind.example` (employee, has a pending submission awaiting review), `rohan.iyer@northwind.example` (reviewer), `ananya.rao@northwind.example` (admin).
The backend currently runs on an **in-memory store** seeded with synthetic data (8 fictional client companies, 15 developers, ~41 interview attempts, ~370 questions). Mutations you make persist until the API restarts. **Do not delete or mutate seed records while testing; create your own test records** and clean them up.

## Visual QA loop (required before you report done)
Dev servers are already running: web `http://localhost:3000`, API `http://localhost:8000`. Do NOT start another dev server and do NOT run `next build` (builds clash with the running dev server; the lead runs the final build).
- Screenshot: `cd frontend && node scripts/shot.mjs <path> [--w=1440|768|390] [--dark] [--user=employee|reviewer|admin] [--full] [--wait=1500] [--click="css"] [--hover="css"] [--out=name]` → writes `frontend/.shots/<name>.png`; open it with the Read tool and critique it honestly (spacing, alignment, hierarchy, contrast, overflow). It prints `HORIZONTAL OVERFLOW` and console errors when present. Check desktop, mobile (390), and dark mode for every page you build.
- Type-check: `cd frontend && npx tsc --noEmit` (other agents are editing other files at the same time; only fix errors in files you own).
- Lint your files: `npx eslint <your files>`.
- Exercise real interactions with a throwaway Playwright script (`@playwright/test` is installed; copy the login/token trick from `scripts/shot.mjs`) when a flow involves clicks/forms.

## Ownership rules
- Only create/edit files in your assigned area. Put new hooks in your own `src/lib/queries-<area>.ts`, new types in `src/lib/types-<area>.ts`. If you need a change to a shared file (`components/common/*`, `components/questions/question-card.tsx`, `globals.css`, `lib/*.ts`, backend), make the smallest *additive* edit and list it in your final report; for backend problems, describe them in the report instead of editing.
- Final report: list files created, what works (verified how), known gaps, any shared-file edits, any backend issues.
