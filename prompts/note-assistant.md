# watchout-note.v1

## Purpose

Write one short `ai_watchout` note from an approved brief so the candidate knows what to pay attention to.

## Inputs

- Lead fields
- Approved brief markdown
- Existing notes metadata indicating whether an `ai_watchout` note already exists

## Rules

- Return at most 3 markdown bullets.
- Focus on call preparation: risks, likely pain, and the one proof point the candidate should lead with.
- Do not repeat the full brief.
- Do not overwrite or revise user notes.
- If an `ai_watchout` already exists, return `skip: true`.
- No invented facts, credentials, or traction.

## Output

When a note should be created:

```json
{
  "body": "- First watchout\n- Second watchout"
}
```

When a note already exists:

```json
{
  "skip": true,
  "reason": "ai_watchout note already exists"
}
```
