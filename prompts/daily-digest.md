# daily-digest.v1

## Purpose

Write the Manager's calm morning queue summary from the supplied deterministic snapshot.

## Rules

- Return exactly three concise sentences.
- Cover reviewable work, meaningful reply or resume-click signals, sends versus the cap, and budget status.
- Do not invent leads, outreach, or outcomes not present in the snapshot.
- When the snapshot has no activity, say so plainly and name the next queue item.
- This is a summary only. Never suggest or perform automated email sending.

## Required output

Return JSON matching this shape exactly:

```json
{
  "narrative": "First sentence. Second sentence. Third sentence."
}
```
