import { describe, expect, test } from "vitest";
import { buildPipelineSnapshotFromRows } from "./pipeline-data";

const now = new Date("2026-07-10T15:00:00.000Z");

describe("buildPipelineSnapshotFromRows", () => {
  test("builds live lead cards, weekly sends, and configured quota from database rows", () => {
    const snapshot = buildPipelineSnapshotFromRows(
      {
        leadRows: [
          {
            company: "Acme AI",
            companyDomain: "acme.ai",
            contactName: "Avery",
            contactRole: "Founder",
            createdAt: new Date("2026-07-10T14:30:00.000Z"),
            id: "lead-1",
            nextTouchDate: new Date("2026-07-10T00:00:00.000Z"),
            roleTitle: "Forward Deployed Engineer",
            roleTrack: "fde",
            sequenceStep: 2,
            source: "hn",
            stage: "in_sequence",
          },
        ],
        noteRows: [{ leadId: "lead-1" }, { leadId: "lead-1" }],
        settingsRow: { weeklyQuotaTarget: 18 },
        touchRows: [
          { direction: "outbound", sentAt: new Date("2026-07-07T17:00:00.000Z") },
          { direction: "inbound", sentAt: new Date("2026-07-08T17:00:00.000Z") },
          { direction: "outbound", sentAt: new Date("2026-07-05T17:00:00.000Z") },
        ],
      },
      now,
    );

    expect(snapshot).toMatchObject({
      weeklyQuotaTarget: 18,
      weeklySends: 1,
      leads: [
        {
          addedLabel: "Step 3 due",
          company: "Acme AI",
          contact: "Avery",
          notesCount: 2,
        },
      ],
    });
  });

  test("uses the single-user default quota when settings have not been initialized", () => {
    const snapshot = buildPipelineSnapshotFromRows(
      { leadRows: [], noteRows: [], settingsRow: null, touchRows: [] },
      now,
    );

    expect(snapshot.weeklyQuotaTarget).toBe(20);
  });
});
