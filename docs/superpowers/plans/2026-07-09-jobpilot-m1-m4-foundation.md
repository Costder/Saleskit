# JobPilot M1-M4 Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the first independently runnable JobPilot slice from `JOBPILOT_SPEC.md`: app skeleton, schema, deterministic pipeline core, PWA shell, job route scaffolding, and Mission Control home UI.

**Architecture:** Deterministic logic lives in `src/lib/*` and is tested with Vitest before UI or job routes depend on it. Drizzle schema in `src/db/schema.ts` is the source of database truth, while the initial UI uses typed seed data until real Neon credentials are configured. LLM and external-service integrations are scaffolded behind typed wrappers so no outbound email, Gmail read, or OpenRouter call runs without explicit env configuration.

**Tech Stack:** Next.js App Router, TypeScript strict, Tailwind CSS v4, Clerk, Neon serverless Postgres, Drizzle, Zod, Lucide, Vitest.

---

### Task 1: Repository And Skeleton

**Files:**
- Modify: `package.json`
- Create: `.env.example`
- Create: `drizzle.config.ts`
- Create: `src/app/manifest.ts`
- Rename: `design/mockup-light.png`, `design/mockup-dark.png`
- Modify: `README.md`

- [x] **Step 1: Initialize Next app and dependencies**

Run: `npx create-next-app@latest jobpilot --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm --yes`

Expected: Next app with App Router, TypeScript, Tailwind, ESLint.

- [x] **Step 2: Add fixed-stack packages**

Run: `npm install @clerk/nextjs @neondatabase/serverless drizzle-orm zod lucide-react recharts swr clsx tailwind-merge`

Run: `npm install -D drizzle-kit vitest jsdom @testing-library/react @testing-library/dom @testing-library/jest-dom @vitejs/plugin-react`

Expected: package scripts can run `lint`, `typecheck`, `test`, `build`, and Drizzle commands.

- [x] **Step 3: Add environment contract**

Add `.env.example` with only names, never secrets: `DATABASE_URL`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `ALLOWED_USER_EMAIL`, `CRON_SECRET`, `OPENROUTER_API_KEY`, `LLM_MONTHLY_BUDGET_USD`, `NEXT_PUBLIC_LOGO_DEV_TOKEN`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN_ENCRYPTION_KEY`.

- [x] **Step 4: Verify skeleton**

Run: `npm run lint`, `npm run typecheck`, `npm test`.

Expected: all pass after later tasks add implementation.

### Task 2: Drizzle Data Model

**Files:**
- Create: `src/db/schema.ts`
- Create: `src/db/client.ts`
- Create: `drizzle.config.ts`

- [x] **Step 1: Define enums exactly from spec**

Create Drizzle enums for lead stage, role track, location type, source, touch channel, direction, draft status, event type, note author, note kind, task type, task status, tier, review verdict.

- [x] **Step 2: Define tables exactly from spec**

Create tables `leads`, `touches`, `drafts`, `events`, `notes`, `briefs`, `tasks`, `reviews`, `agent_runs`, `job_runs`, `settings`, including `id`, `created_at`, `updated_at`, foreign keys, and the required indexes.

- [x] **Step 3: Generate migration**

Run: `npm run db:generate`.

Expected: Drizzle emits a migration under `drizzle/` without raw handwritten SQL edits.

### Task 3: Deterministic Pipeline Core

**Files:**
- Create: `src/lib/qualification.test.ts`
- Create: `src/lib/pipeline.test.ts`
- Create: `src/lib/cadence.test.ts`
- Create: `src/lib/qualification.ts`
- Create: `src/lib/pipeline.ts`
- Create: `src/lib/cadence.ts`
- Create: `src/lib/stages.ts`

- [x] **Step 1: Write failing tests**

Run: `npm test -- src/lib/qualification.test.ts src/lib/pipeline.test.ts src/lib/cadence.test.ts`

Expected: FAIL because the modules do not exist yet.

- [x] **Step 2: Implement score gating**

`shouldQualifyLead()` returns true only when score is at least 7 and at least 3 of 4 qualification booleans are true.

- [x] **Step 3: Implement `transitionLead()`**

All stage changes go through this function. It rejects illegal transitions, writes a stage-change event payload, sets `sequenceStep`/`nextTouchDate` on step-1 draft approval, sets `reviveAt` on closed-lost, and allows one closed-lost revival.

- [x] **Step 4: Implement cadence math**

`nextSequenceDate()` uses configurable day offsets and date-only output. `reviveDate()` returns today plus 45 days. Invalid sequence steps throw.

- [x] **Step 5: Verify**

Run: `npm test -- src/lib/qualification.test.ts src/lib/pipeline.test.ts src/lib/cadence.test.ts`.

Expected: PASS.

### Task 4: Job Routes And Router Scaffold

**Files:**
- Create: `src/lib/jobs.ts`
- Create: `src/app/api/jobs/[job]/route.ts`
- Create: `.github/workflows/jobpilot-cron.yml`

- [x] **Step 1: Implement cron auth**

Every POST checks `Authorization: Bearer ${CRON_SECRET}` and rejects missing, short, or mismatched secrets with 401.

- [x] **Step 2: Implement known job registry**

Registry includes `ingest-hn`, `scan-gmail`, `score-leads`, `cadence-tick`, `build-briefs`, and `daily-digest`.

- [x] **Step 3: Add GitHub Actions schedule**

Use schedules from §5 exactly, with curl POSTs to the matching routes and `CRON_SECRET` from GitHub Actions secrets. Do not add Vercel Cron.

### Task 5: Mission Control UI Foundation

**Files:**
- Create: `styles/tokens.css`
- Modify: `src/app/globals.css`
- Modify: `src/app/layout.tsx`
- Modify: `src/app/page.tsx`
- Create: `src/components/*.tsx`
- Create: `src/lib/mock-data.ts`
- Create: `src/app/pipeline/page.tsx`
- Create: `src/app/leads/[id]/page.tsx`
- Create: `src/app/stats/page.tsx`
- Create: `src/app/ops/page.tsx`
- Create: `src/app/settings/page.tsx`

- [x] **Step 1: Add design tokens**

Tokens come from §9.0. Hardcoded hex values are allowed only in `styles/tokens.css`.

- [x] **Step 2: Build shared components**

Implement `StatCard`, `QuotaRing`, `StageChip`, `LeadCard`, `KanbanColumn`, `ActivityFeed`, `AgentRoster`, and `DraftReviewCard` from the component contracts.

- [x] **Step 3: Compose first six screens**

Home is the complete Overview screen. Pipeline, Lead detail, Stats, Ops, and Settings are functional scaffold screens with matching layout language and no marketing hero.

- [x] **Step 4: Verify responsive shell**

Run local app and inspect at 390px and 1280px. Confirm no horizontal scroll and touch targets are at least 44px.

### Task 6: Review And Completion Gate

**Files:**
- All changed files

- [x] **Step 1: Run verification**

Run: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.

Expected: all pass.

- [x] **Step 2: Subagent review**

Dispatch a `gpt-5.5` medium reviewer for spec compliance and code quality before claiming this slice complete.

- [x] **Step 3: Fix review findings**

Fix Critical and Important findings. Re-run verification after fixes.
