# Cora Benchmark: JobPilot

## Scope

This is a product-direction and UX benchmark, not a claim that JobPilot is a copy of Cora. It uses Cora's public About page as a messaging and operating-model reference, reviewed on 2026-07-12: <https://www.cora.ai/about>.

Cora frames post-sale as the work after a deal closes: agents gather customer signals, move onboarding and adoption work forward, build a value story, protect renewals, and leave people with the high-judgment relationship work. The public page is not a product UI specification, so the UI comparison below is limited to the clarity and operating model that page communicates.

## JobPilot's equivalent mission

JobPilot is a single-user, local job-search relationship operator.

Its lifecycle is:

1. Choose the right people and companies to pursue.
2. Capture an inbound offer, referral, reply, or outbound lead.
3. Research the company, opportunity, and likely interview context.
4. Qualify the opportunity and prepare a useful first message or call.
5. Let the user make the real-world decision to send, apply, meet, or accept.
6. Treat an accepted offer as day 0, prepare the relationship plan through the first 90 days, and continue quarterly relationship reviews locally.

The important adaptation is that the "customer" is the founder, hiring manager, recruiter, or team relationship. JobPilot must help the candidate earn trust before the offer and keep it after the offer. It must not automate human commitments on the candidate's behalf.

## Scorecard

Scores describe the current local implementation, not planned work.

| Area | JobPilot today | Score | Cora benchmark lesson |
| --- | --- | --- | --- |
| Inbound and outbound intake | Incoming messages can be saved and triaged. Leads and referrals can enter a local pipeline. | 8/10 | One lifecycle should start from every signal, not separate tools. |
| Research and fit | Target-and-fit checks, company research, source citations, deterministic gates, and manager QA are implemented. | 8/10 | Agents should turn scattered signals into an actionable next move. |
| Human approval and safety | JobPilot does not send, apply, call, schedule, or accept. It records evidence, quality checks, and token use. | 9/10 | Preserve the human for trust-sensitive decisions. This is a strength for a personal job search. |
| Conversation readiness | Drafts, call questions, close plans, briefs, and lead timelines are available, but the path is spread across several screens. | 6/10 | The right context should be available at the moment a person needs to act. |
| Aftercare | A Manager-checked plan creates durable day-0, 7, 30, 60, and 90 relationship tasks with due dates, proof, blocker handling, and a deterministic daily queue. Completing a quarterly review schedules the next one locally. | 8/10 | Winning is day 0. The loop makes follow-through visible while keeping contact and commitments human-owned. |
| Usage and optimization | Provider, model, prompt size, tokens, latency, cost source, and quality signals are tracked. | 8/10 | Agent work needs an observable quality and cost layer, not blind automation. |
| UI and demo clarity | The controls are direct and locally focused; the previous workflow depended on the Playbook for explanation. The guided tour now gives a presenter path. | 7/10 | Tell one simple outcome story before exposing operational detail. |

## What JobPilot does better for this use case

- Keeps high-consequence job-search actions under human approval.
- Uses source citations, deterministic quality checks, and manager review rather than treating model output as fact.
- Makes token and provider use visible, including local Codex OAuth runs.
- Covers both inbound and outbound opportunities in the same local relationship record.
- Starts aftercare from the original opportunity context rather than treating acceptance as the final stage.

## Important gaps before calling the relationship loop complete

### 1. Make the lead page the one-screen relationship cockpit

The lead detail already contains research, fit, drafts, inbound plans, notes, and a timeline. It should add a compact "next best action" area that states: the current stage, what evidence is missing, the next human decision, and the next aftercare milestone when the lead is won.

### 2. Add proactive relationship signals from approved local sources

Cora's operating model depends on signals arriving before risk becomes obvious. JobPilot should eventually surface only approved signals such as a manual follow-up date, a reply, an interview outcome, a resume-click event, and an aftercare milestone. It should not infer personal interest or fabricate a relationship signal.

### 3. Measure job-search outcomes, not only agent effort

Token telemetry is strong, but the reports should add a simple funnel: sourced, researched, qualified, replied, interview, offer, accepted, and aftercare milestone completed. That makes it possible to learn which sources, target profiles, and messages lead to real outcomes.

### 4. Keep the interface centered on one question

The simple question for every screen should be: "What is the next best relationship action, and what proof supports it?" The guided tour establishes this narrative. The next UI refinement should carry it into the lead detail and daily digest.

## Demo positioning

Do not present JobPilot as a generic CRM or a system that replaces judgment. Present it as:

> A local, evidence-checked job-search relationship operator that turns every referral, target, and offer into the next prepared human conversation, then protects the relationship after day 0.

For a live walkthrough, begin at `/tour`, show one target-and-fit check, one incoming opportunity plan, one researched lead, the human approval boundary, the aftercare command, and the usage report.
