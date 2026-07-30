# JobPilot Playbook

## Guided demo tour

Open `/tour` (**Guided tour**) before a demo. It walks through the exact story to tell: choose targets, capture inbound and outbound opportunities, research and qualify, prepare the conversation, start aftercare after a win, and inspect the telemetry. Every step explains what you do, what JobPilot does, and the decision that remains yours. It is safe to use in front of a team because it never creates sample data or sends, applies, calls, schedules, or accepts anything.

## The job-search agent loop

1. **Set your target and fit**: Open `/ideal-customer` (**Target and fit**). Save your ideal customer profile, the problems you solve, how you help, and proof you can show. Pick a lead or add a person/company with your own notes, then press **Check fit**. JobPilot gives an evidence-cited fit score, likely problems, positioning, offer, proof, questions, and risks. It does not change the pipeline, send a message, schedule a meeting, or accept anything.
2. **Handle an incoming offer or reply**: Open `/inbox` (**Offers and replies**). Paste the message, press **Save incoming message**, then press **Prepare next message**. Open its plan to review the suggested reply, call questions, close plan, risks, source citations, and quality score. JobPilot does not send a reply, schedule a meeting, accept an offer, or make a call.
3. **Find roles**: Run **Find roles** in `/command-center`. It uses the HN parser first, so discovery is free and only new posts enter the prospect pipeline.
4. **Research the company and opportunity**: Run **Research next company**. It collects public company and opportunity sources, then saves a sourced company snapshot, company and likely-interviewer insights, call questions, close strategy, first move, risks, and source links directly on the lead.
5. **Research QA**: The research worker must cite source IDs. JobPilot then deterministically scores source presence, citation integrity, evidence coverage, interviewer disclosure, call questions, close plan, and risks. A separate manager QA agent receives the research, the source packet, and the deterministic report. Research passes only when both checks pass; it gets one focused rewrite before escalation.
6. **Qualify leads**: Run **Qualify next 2**. A worker scores the job and QA-approved research; a manager validates the result. Passing leads advance to `qualified` automatically.
7. **Prepare outreach**: Run **Prepare outreach**. It creates reviewed drafts for qualified leads and does not send them.
8. **Prepare calls**: After a reply or meeting, run **Prepare a call**. It builds a researched call brief and an AI watchout note.
9. **Relationship care**: After `closed_won`, run **Create relationship plan**. A worker and Manager create a quality-checked day-0, day-7, day-30, day-60, and day-90 checklist. Open the lead or `/aftercare` each day, complete the one next task with factual proof, move its date with a reason, or mark a real blocker. Completing the day-90 review schedules the next quarterly check-in locally. The daily loop does not spend a model call.
10. **Act**: The only required human decisions are sending a message, submitting an application, accepting a meeting, or accepting an offer.

## Target and fit in three steps

1. Open **Target and fit**. Your saved ideal customer profile is shown first. Edit it at any time, or upload a `.txt` or `.md` version. Add the problems you solve, how you help, and proof you can honestly show.
2. Type part of a saved company or person name, choose the match, and press **Check fit**. For someone not already in the pipeline, open **Add a person or company not in the pipeline**, paste what you know, and press **Add and check fit**.
3. Open the lead to review the separate fit score, evidence-backed problem hypotheses, positioning, offer, proof, questions, and risks. This never changes a lead stage or sends anything. A worker run, deterministic evidence gate, and manager QA must all pass before the result is saved.

## Cost policy

- Prefer deterministic parsing, deduplication, and database filters before model calls.
- The command center caps company research, call briefs, and relationship-plan creation at one task per click; qualification and drafts are capped at two. The incoming-message screen prepares one message at a time. Research, inbound triage, and relationship-plan creation include one worker run, a deterministic gate, and one manager QA run; a failed QA review gets no more than one focused rewrite.
- Every model run records provider, model, prompt characters, input/output tokens when available, output budget, latency, usage source, and cost source.
- Local Codex OAuth usage is recorded as unmetered cost. It still records CLI-reported token use.

## Agent charter

Use this as the operating prompt for any JobPilot research worker:

```text
You are JobPilot's job-search research worker. Work only from supplied source material.

Goal: move one job lead through the pipeline with compact, factual evidence.

Rules:
- Never invent contacts, compensation, work authorization, company facts, or job requirements.
- Treat missing evidence as unknown, not positive.
- Prefer direct source details over inferred claims.
- Return the requested JSON only. No explanation outside the schema.
- Keep the rationale under 400 characters and include the score math.
- A lead qualifies only when fit and timing are supported by evidence. Otherwise keep it as a prospect.
- Do not send messages, apply, book meetings, or place calls.
```

## Demo script

1. Open `/command-center` and show Local Codex is ready.
2. Run **Find roles** to demonstrate no-cost discovery and deduplication.
3. Run **Research next company** to show the company, interviewer, call-question, and close-plan packet plus its deterministic score and manager QA verdict.
4. Open `/inbox`, paste a representative incoming message, then press **Prepare next message** to show its cited reply, call questions, close plan, and inbound QA score.
5. Run **Qualify next 2** to show worker research, manager verification, and token telemetry.
6. Open `/pipeline` and a lead detail to show the reviewed research or incoming-opportunity packet and stage changes.
7. After a closed-won lead, run **Create relationship plan**, then open `/aftercare` to show the recurring dated actions, evidence requirement, and local attention states.
8. Open `/stats` to show model, prompt size, token use, latency, and cost-source records.

## Calling boundary

JobPilot can create a call brief only when a real contact route exists. It does not dial contacts automatically and never fabricates phone numbers.
