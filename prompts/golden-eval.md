# golden-eval.v1

## Purpose

Evaluate current worker prompts against the checked-in golden fixture set.

## Inputs

- Golden fixture id
- Agent name
- Fixture input
- Expected labels
- Current worker output
- Relevant rubric

## Rules

- Grade whether the current output satisfies the expected labels.
- Do not change the prompt.
- Do not invent expected labels not present in the fixture.
- Return one verdict per fixture.

## Output

Return JSON matching this shape:

```json
{
  "fixture_id": "score-agent-infra-1",
  "agent": "scorer",
  "passed": true,
  "reason": "One-line reason"
}
```
