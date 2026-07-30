# Relationship Task Loop

## Purpose

An accepted role is day 0, not the finish line. JobPilot turns the initial relationship plan into dated, local tasks so a good start, trust, and early value do not depend on memory alone.

## Design rules

1. **Start from an approved plan.** A worker creates one structured 0/7/30/60/90-day plan from the accepted opportunity and approved research. A deterministic check requires every milestone to have a next action, success criterion, and evidence to record. A Manager agent reviews the plan before it is saved.
2. **Keep daily operation deterministic.** Due dates, overdue state, blocked state, and the next relationship action come from local database records. The daily scheduled aftercare job does not spend tokens after plan creation. Completing a quarterly review creates the next quarterly check-in locally.
3. **Make the human action obvious.** Dashboard shows one next relationship action. The lead record shows the full checklist. Relationship care shows only the next task for every active relationship.
4. **Require evidence, not checkbox theater.** Completing a task requires a short factual note. Moving a task requires a reason. Blocking a task records what needs help. Every update is saved in the relationship record and timeline.
5. **Never act as the candidate.** The system does not send a follow-up, book a meeting, accept a commitment, or fabricate a signal. It can prepare a plan and preserve the context for a human decision.
6. **Use agents only when judgment adds value.** Agent work is bounded to creating and quality-checking the initial plan. A future explicit refresh can use saved completion evidence, but no silent daily LLM polling is allowed.

## Relationship milestones

The first plan must include exactly five checkpoints:

- **Day 0:** confirm expectations and first priorities.
- **Day 7:** share first progress and verify direction.
- **Day 30:** review early value, risks, and the next priority.
- **Day 60:** strengthen trust, surface blockers, and expand useful ownership.
- **Day 90:** review the relationship, feedback, and first-quarter impact; agree the next objective.

The day-90 review starts the ongoing loop. When you complete it with factual proof, JobPilot creates the next quarterly relationship review 90 days later. This is local scheduling, not an AI run and not an automatic message.

Each task has an owner (`You`), a relationship target from the lead, a due date, a specific next action, a definition of done, and the proof to record. Its attention state is derived locally: `overdue`, `due today`, `needs help`, `coming up`, or `done`.

## Basis for the workflow

- [Cora](https://www.cora.ai/about) frames the deal as day 0 and focuses post-sale work on timely value, risk detection, and keeping humans available for relationship work.
- [Gainsight](https://support.gainsight.com/gainsight_nxt/Success_Plans/User_Guides/Create_Success_Plan) describes success plans as structured goals, actions, owners, due dates, and progress tracking.
- [HubSpot](https://blog.hubspot.com/service/customer-success-plan-templates) recommends clear outcomes, named owners, target dates, risk tracking, evidence, and a regular review cadence.

JobPilot adapts these ideas to a personal job search: the relationship is with the founder, hiring manager, recruiter, or team, and all external communication remains human-approved.
