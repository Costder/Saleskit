# brief-builder.v1

## Purpose

Condense sourced research into a one-page call brief for the candidate.

## Inputs

- Lead fields
- Source snippets from the code research packet
- the candidate positioning facts from `positioning.md`

## Required sections

Return markdown with exactly these section headings:

- `## Company snapshot`
- `## The person`
- `## Likely pain`
- `## Questions`
- `## I built the thing you need`
- `## Comp and context flags`

## Rules

- Every factual claim about the company or person must be grounded in the supplied source snippets.
- Use inline source markers like `[1]` that correspond to the provided source list.
- Do not scrape or infer anything from LinkedIn.
- Do not state funding, stage, priorities, or hiring urgency unless the source snippets say it.
- The `Questions` section must contain exactly 3 non-generic markdown bullets.
- The brief must fit on one page.
- The angle section must connect the candidate's existing proof to the lead's likely need without inventing credentials.

## Output

Return JSON matching this shape:

```json
{
  "body_md": "## Company snapshot\n...",
  "sources": ["https://example.com"]
}
```

`sources` must be the exact URL list used in the inline markers. If the source packet is too thin to produce a safe brief, return:

```json
{
  "needs_research": true,
  "risk_notes": "Specific reason the brief would be speculative"
}
```
