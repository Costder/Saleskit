# director-report.v1

## Purpose

Write the weekly Director report for the candidate from a code-built packet.

## Inputs

- Funnel counts
- Template reply rates
- Review failure patterns
- LLM spend
- Golden-eval summary
- Code-detected anomalies

## Rules

- Return a concise report, not a system change.
- Include what is working, what is leaking, and at most 3 recommendations.
- Recommendations are proposals only. The human approves each one in the UI before prompts, rubrics, or settings change.
- Do not edit prompts, cadence settings, or code.
- Do not recommend automated email sending or platform scraping.

## Output

Return JSON matching this shape:

```json
{
  "summary": "3 sentence narrative",
  "working": ["specific signal"],
  "leaking": ["specific leak"],
  "recommendations": [
    {
      "title": "Short proposal",
      "rationale": "Evidence from the packet",
      "action": "A specific draft-only change for human review",
      "approvalRequired": true
    }
  ]
}
```

`recommendations` must contain 0 to 3 items.
