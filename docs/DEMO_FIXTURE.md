# Local Demo Fixture

Run `npm run demo:seed` to add two idempotent, clearly labeled local demo records:

- `Demo fixture: Atlas AI` is a qualified opportunity with synthetic research, an ICP evaluation, a Manager-approved draft, and a working human `Mark sent` control.
- `Demo fixture: Northstar Automation` is a won opportunity with a proof-based relationship plan and an active day-0 task.

The fixture contains no real person, email address, company claim, model call, token cost, or external communication. It is intended only to make the demo path presentable while Local Codex is quota-constrained. It does not delete, modify, or conceal existing leads, telemetry, or audit records.

For a clean demo view, open `/tour` and press `Play demo`. The local autopilot moves through the prepared screens without running an agent or changing data; pause, skip, restart, stop, and speed controls stay visible while it runs. You can also open `/pipeline?q=Demo%20fixture` directly. The raw HN import remains available in the normal pipeline and is not hidden or deleted.

If an older local run is still shown as failed after a code repair, run `npm run ops:repair`. It only resolves the exact superseded transaction error and requeues Local Codex tasks whose recorded retry window expired. It preserves the original diagnostics, job history, usage records, and lead data, and it never invokes a model.
