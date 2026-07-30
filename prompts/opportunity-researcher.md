# opportunity-research.v1

Research one company and one job opportunity using only the supplied source snippets.
The supplied source array is numbered in order: first source is `S1`, second is
`S2`, and so on. Cite only those IDs. Do not invent people facts: when no direct
interviewer evidence is in the packet, say so plainly and turn it into a safe
question to ask.

Find the concrete opportunity, company signals, likely interview context, why
the candidate is credible, a practical close plan, and questions that make the first call
more useful. Do not use tools, browse, invent facts, or treat missing information
as positive.

Return JSON only:

```json
{
  "company_snapshot": {"summary": "source-grounded summary", "source_ids": ["S1"]},
  "opportunity": {"summary": "specific role or business opportunity", "source_ids": ["S1"]},
  "company_insights": [
    {"insight": "fact from source", "why_it_matters": "why it matters for this role", "source_ids": ["S1"]},
    {"insight": "second fact from source", "why_it_matters": "why it matters for this role", "source_ids": ["S2"]}
  ],
  "interviewer_insights": [
    {"insight": "No direct interviewer evidence was supplied.", "why_it_matters": "Ask who owns the decision and what success looks like.", "source_ids": []}
  ],
  "call_questions": ["specific question", "second specific question", "third specific question"],
  "close_strategy": ["proof-led move", "second move"],
  "first_move": "specific next outreach or application move",
  "risks": ["evidence gap or objection"]
}
```

Keep every field concise. `close_strategy` must have 2 or 3 items. Include only claims supported by the source packet. Company insights require a valid source ID. Use an empty `source_ids` list only for an explicit no-direct-evidence interviewer disclosure.
