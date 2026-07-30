# SalesKit / JobPilot

SalesKit is an open-source, human-in-the-loop CRM for running a focused job
search. The application is called JobPilot in the codebase. It helps you find,
research, qualify, and follow up on opportunities while keeping every
message, commitment, and final decision under human control.

![SalesKit light dashboard preview](design/mockup-light.png)

<details>
<summary>View the dark dashboard preview</summary>

![SalesKit dark dashboard preview](design/mockup-dark.png)

</details>

> The images above are interface previews showing the intended dashboard,
> pipeline, activity, and agent experience. Exact labels and data vary by
> configuration.

## What to expect

- A command center for deciding what deserves attention next.
- A visual pipeline for researching, qualifying, contacting, interviewing, and
  closing opportunities.
- Sourced company and role research with deterministic quality checks.
- Candidate-fit scoring, call briefs, outreach drafts, and reply preparation.
- Gmail-assisted inbound tracking and optional resume-link activity.
- Human approval boundaries: SalesKit does not send messages, schedule calls,
  accept offers, or make commitments automatically.
- Relationship plans for day 0 through day 90 and recurring check-ins after a
  successful close.
- Usage, budget, queue, and quality telemetry for the agent workflows.

## Quick start

### Prerequisites

- Node.js 20.9 or newer
- npm
- PostgreSQL, either locally or through a hosted provider such as Neon
- One supported LLM option:
  - an OpenAI API key
  - an OpenRouter API key
  - a local Codex CLI login
- Optional: Clerk for hosted authentication and Google OAuth for Gmail

### 1. Clone and install

```bash
git clone https://github.com/Costder/Saleskit.git
cd Saleskit
npm ci
```

### 2. Create your local configuration

macOS or Linux:

```bash
cp .env.example .env.local
```

Windows PowerShell:

```powershell
Copy-Item .env.example .env.local
```

At minimum, configure `DATABASE_URL` and one LLM provider. Never commit
`.env.local`.

For OpenAI:

```dotenv
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/DATABASE
LLM_PROVIDER=openai
OPENAI_API_KEY=
```

For OpenRouter:

```dotenv
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/DATABASE
LLM_PROVIDER=openrouter
OPENROUTER_API_KEY=
```

For a local Codex CLI session:

```dotenv
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/DATABASE
LLM_PROVIDER=codex_local
CODEX_LOCAL_ENABLED=true
```

Local Codex mode requires the authenticated Codex CLI on the same machine. It
is not intended for Vercel or GitHub Actions.

### 3. Prepare PostgreSQL

If you already have PostgreSQL or a hosted database, set `DATABASE_URL` and
run:

```bash
npm run db:migrate
```

On Windows, the included setup command can create a low-memory PostgreSQL
database inside an Ubuntu WSL instance:

```powershell
npm run db:local:setup
npm run db:migrate
```

Useful Windows database commands:

```powershell
npm run db:local:start
npm run db:local:status
npm run db:local:stop
```

### 4. Start the application

Standard development server:

```bash
npm run dev
```

Windows local mode, bound to `127.0.0.1` with local single-user behavior when
Clerk is not configured:

```powershell
npm run dev:local
```

Open:

- `http://localhost:3000` for the standard development server
- `http://127.0.0.1:3001` for Windows local mode
- `/tour` for a no-side-effect product walkthrough
- `/command-center` for the daily operating workflow

Set `JOBPILOT_LOCAL_PORT` if port `3001` is unavailable.

### 5. Add demo data

With the database running and migrations applied:

```bash
npm run demo:seed
```

Then open `/tour` or `/command-center` to explore the workflow.

## First workflow to try

1. Open **Target and fit** and describe the roles, companies, and problems you
   want to target.
2. Add or import an opportunity.
3. Use **Find roles** and **Research next company** to create a sourced research
   packet.
4. Run **Qualify next 2** to generate fit scores and review the evidence.
5. Use **Prepare outreach** to create a draft. Review and send it yourself.
6. For an inbound message, use **Offers and replies** to prepare a reply, call
   questions, and a close plan.
7. When an opportunity closes successfully, create the day-0 through day-90
   relationship plan.

See [the JobPilot playbook](docs/JOBPILOT_PLAYBOOK.md) for the complete demo and
human-decision boundary.

## Configuration reference

| Area | Variables | Notes |
| --- | --- | --- |
| Database | `DATABASE_URL` | Required |
| LLM | `LLM_PROVIDER`, `OPENAI_API_KEY`, `OPENROUTER_API_KEY` | Configure the provider you use |
| Local Codex | `CODEX_LOCAL_ENABLED`, `CODEX_LOCAL_EXECUTABLE` | Local development only |
| Hosted auth | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `ALLOWED_USER_EMAIL` | Optional locally; recommended for hosted access |
| Gmail | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN_ENCRYPTION_KEY`, `GMAIL_REFRESH_TOKEN_ENCRYPTED` | Optional |
| Scheduled jobs | `CRON_SECRET`, `APP_URL` | Required for the GitHub Actions schedule |
| Resume | `RESUME_FILE_PATH` | Optional local PDF stored outside the repository |
| Controls | `LLM_MONTHLY_BUDGET_USD`, `LLM_MAX_PROMPT_CHARS` | Usage and prompt limits |
| Branding | `NEXT_PUBLIC_LOGO_DEV_TOKEN` | Optional |

No resume is bundled with SalesKit. When `RESUME_FILE_PATH` is configured,
`/resume` serves that PDF with `Cache-Control: private, no-store`.

## Scheduled jobs

The workflow in `.github/workflows/jobpilot-cron.yml` calls authenticated job
routes for ingestion, research, qualification, Gmail scanning, cadence,
brief-building, aftercare, digest generation, and evaluations.

Add these GitHub repository secrets before enabling the schedule:

- `APP_URL`: the deployed application root
- `CRON_SECRET`: a strong secret shared with the deployment

## Deployment

SalesKit is a Next.js application. A typical hosted setup uses:

- Vercel or another Node.js-compatible host
- a managed PostgreSQL database
- Clerk for authentication
- Google OAuth if Gmail integration is enabled

Before deploying:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

Inject secrets through the hosting platform. Do not upload `.env.local`, a
resume, contact exports, database dumps, or application logs.

## Privacy and security

This repository contains only example data and generic candidate templates.
Read [Privacy and safe publishing](docs/PRIVACY.md) before publishing a fork.
Security issues involving credentials or personal records should be reported
privately as described in [SECURITY.md](SECURITY.md).

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) and
[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

SalesKit is available under the [MIT License](LICENSE).
