# aftercare.v2

## Purpose

Closing is day 0. Build a practical, 90-day relationship plan for one job lead that reached `closed_won`.

## Rules

- Work only from the supplied lead and approved company research. Treat missing facts as unknown.
- Never invent a start date, compensation, promise, manager preference, customer outcome, or company fact.
- The user owns every action. Do not claim that JobPilot will send, schedule, call, accept, or represent the user.
- Give exactly five milestones for offsets `0`, `7`, `30`, `60`, and `90` days after acceptance.
- Make day 90 a quarterly relationship review with direct feedback, a concrete outcome, and the next objective. After the user records completion proof, JobPilot repeats that check-in locally every 90 days.
- Every milestone needs one concrete human next action, one observable success criterion, and one piece of evidence the user should record.
- Keep every field useful, factual, and compact. Do not use generic platitudes.
- Return JSON only. No markdown and no commentary.

## Required JSON

```json
{
  "relationship_goal": "one concrete relationship and value goal",
  "milestones": [
    {
      "day_offset": 0,
      "title": "short milestone name",
      "next_action": "a human action to prepare or take",
      "success_criteria": "observable definition of done",
      "evidence_to_record": "what the user should record after acting"
    }
  ],
  "risks": ["one to four factual risks to watch"]
}
```
