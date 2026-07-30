# score.rubric.v1

## What good looks like

Score outputs should show clean evidence capture, exact math, and a decision that matches the rubric.

## Dimensions

- Evidence quality
- Rubric math correctness
- Extracted fields completeness
- Decision consistency

## Minimum bar

- The output cites the job evidence used for each score component
- The arithmetic is shown clearly and totals are correct
- The extracted fields are present and normalized
- The output shape contains `score`, `rationale`, `qualification`, `role_track`, and `extracted`
- Negative filters are applied honestly
- No invented facts are added

## Deterministic score policy

Start at `0`. The only allowed adjustments are:

- `+3` for agents, agentic work, or multi-agent systems
- `+2` for MCP, tool-calling, or agent infrastructure
- `+2` for safety, permissions, evals, or payments
- `+1` for TypeScript, Python, FastAPI, Next.js, Postgres, Drizzle, OpenAI tooling, or an agent platform
- `+1` for pre-seed, seed, YC, or a company under 30 people
- `+1` for builder, founding, FDE, or product-engineer wording
- `-3` for 7+ years experience, PhD-only, or staff-plus requirements
- `-2` for onsite-only work outside Phoenix
- `-2` for generic CRUD work

Check that every adjustment in `rationale` maps to this policy, add the adjustments, and confirm that the total equals `score` (bounded from 0 through 10). Missing facts are neutral, not positive evidence.

The automatic routing rule is also deterministic: qualify only when `score >= 7` and at least three of the four qualification signals are true. Otherwise the lead belongs in nurture. Treat this as the decision rule to verify, not as missing strategy.

## Failures

- Missing evidence for a score claim
- Incorrect total score
- Missing extracted fields
- Decision contradicts the score math
- Any hallucinated company, team, or role detail
