# JobPilot

JobPilot is an open-source, human-in-the-loop CRM for managing a job search
pipeline. It researches and scores opportunities, prepares outreach and call
briefs, tracks replies, and supports relationship follow-up without sending
messages or making commitments automatically.

This repository contains only example data and generic candidate templates.
Never commit resumes, contact exports, production databases, `.env` files, or
other personal data. See [Privacy and safe publishing](docs/PRIVACY.md) before
publishing a fork.

## Setup

JobPilot uses PostgreSQL, Drizzle, Clerk, and GitHub Actions scheduled jobs. It can use a
local WSL PostgreSQL database or a cloud PostgreSQL URL such as Neon.

### Environment

Copy `.env.example` to `.env.local` and fill in the values:

- `DATABASE_URL`
- `RESUME_FILE_PATH` (optional; local PDF path outside the repository)
- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
- `CLERK_SECRET_KEY`
- `ALLOWED_USER_EMAIL`
- `CRON_SECRET`
- `OPENROUTER_API_KEY`
- `OPENAI_API_KEY`
- `LLM_PROVIDER`
- `CODEX_LOCAL_ENABLED`
- `CODEX_LOCAL_EXECUTABLE`
- `LLM_MONTHLY_BUDGET_USD`
- `NEXT_PUBLIC_LOGO_DEV_TOKEN`
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GMAIL_REFRESH_TOKEN_ENCRYPTION_KEY`
- `GMAIL_REFRESH_TOKEN_ENCRYPTED`

For GitHub Actions, add these repository secrets:

- `CRON_SECRET`
- `APP_URL`

`APP_URL` should point at the deployed app root, such as the production Vercel URL.

No resume is bundled with JobPilot. To enable `/resume`, set
`RESUME_FILE_PATH` to a PDF stored outside the repository. The route serves the
configured file with `private, no-store` caching.

### LLM providers

JobPilot supports three provider modes. Select a provider in Settings; `LLM_PROVIDER`
can override that saved choice for a specific environment.

- `openrouter`: the existing OpenRouter Chat Completions path. Set
  `OPENROUTER_API_KEY`.
- `openai`: the deployed OpenAI Responses API path. Set `OPENAI_API_KEY`.
  The default OpenAI tier models are `gpt-5.4-mini` (worker), `gpt-5.4`
  (manager), and `gpt-5.5` (Director).
- `codex_local`: a local-only path that invokes the installed Codex CLI using
  its `codex --login` OAuth session. Set `CODEX_LOCAL_ENABLED=true` and run
  JobPilot on the same machine as Codex. This mode uses a read-only,
  ephemeral CLI execution and lets the OAuth-authenticated Codex client select
  its supported default model unless you override it in Settings. It is intentionally unsuitable for Vercel or
  GitHub Actions. Local Codex subscription runs record the model plus
  CLI-reported input and output tokens when available. They are marked as
  OAuth cost because the CLI does not provide a per-call dollar price.

### Local database

On Windows, you can use an Ubuntu WSL instance instead of Docker. The setup script
installs PostgreSQL in WSL, binds it only to localhost, creates the local `jobpilot` role and
database, writes a generated local `DATABASE_URL` to `.env.local`, and applies a low-memory
profile: 64 MB shared buffers, 4 MB work memory, 10 server connections, and a three-connection
JobPilot pool.

```bash
npm run db:local:setup
npm run db:migrate
```

Start the database before local development, and stop it when JobPilot is not in use:

```bash
npm run dev:local
npm run db:local:stop
```

`npm run dev:local` and `npm run start:local` bind JobPilot to `127.0.0.1` and enable
the local single-user mode when no Clerk credentials are configured. This keeps the dashboard
off the local network; use the cloud/Clerk configuration for remote access. Use
`npm run db:local:status` to check whether the WSL database is ready. The default local URL is
`http://127.0.0.1:3001`; set `JOBPILOT_LOCAL_PORT` to use another free local port.

### Database migrations

Generate Drizzle migrations from the schema:

```bash
npm run db:generate
```

Run migrations against the `DATABASE_URL` in `.env.local` (local WSL PostgreSQL or cloud):

```bash
npm run db:migrate
```

### Scheduled jobs

Each scheduled job is an authenticated `POST` to a Next.js route.

Local invocation pattern:

```bash
curl -X POST \
  -H "Authorization: Bearer $CRON_SECRET" \
  "http://localhost:3000/api/jobs/ingest-hn"
```

The GitHub Actions schedule lives in `.github/workflows/jobpilot-cron.yml` and calls:

- `/api/jobs/ingest-hn`
- `/api/jobs/research-leads`
- `/api/jobs/triage-inbound`
- `/api/jobs/scan-gmail`
- `/api/jobs/score-leads`
- `/api/jobs/cadence-tick`
- `/api/jobs/build-briefs`
- `/api/jobs/aftercare`
- `/api/jobs/daily-digest`
- `/api/jobs/golden-eval`
- `/api/jobs/weekly-review`

### Operating the pipeline

Use `/command-center` as the daily control surface. The intended order is
**Find roles**, **Research next company**, **Qualify next 2**, and then
**Prepare outreach**. Research creates a sourced company snapshot, opportunity
assessment, company and interviewer insights, call questions, close strategy,
first move, and risks before a lead can be scored. Every research packet must
pass a deterministic evidence-quality score and a separate manager QA review;
one focused rewrite is permitted before escalation.
For a message that comes to you first, use **Offers and replies** instead: paste
the message, save it, prepare one plan, and review the source-cited suggested
reply, call questions, close plan, and inbound QA score on the lead. The app
does not send, schedule, call, or accept anything automatically.
Use **Target and fit** to save an ideal customer profile and the problems you solve,
then evaluate an existing or manually added person/company. The resulting 0-100
fit score, problem hypotheses, offer positioning, proof, questions, and risks are
advisory only and must pass evidence and manager QA before they are shown.
After a lead is marked `closed_won`, use **Create relationship plan** to create
the Manager-checked day-0, day-7, day-30, day-60, and day-90 relationship tasks.
Open `/aftercare` or the lead record to complete each task with factual proof,
move a date with a reason, or flag a blocker. Completing the day-90 review
locally schedules the next quarterly check-in. The recurring attention loop
does not send messages or spend a model call. See
`docs/JOBPILOT_PLAYBOOK.md` for the demo script and the complete human decision
boundary.

For a demo-ready walkthrough, open `/tour`. It presents the lifecycle from target selection through inbound and outbound intake, QA-backed preparation, close, aftercare, and usage telemetry without creating data or triggering an agent run.
