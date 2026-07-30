import { describe, expect, test } from "vitest";
import {
  buildDailyDigestSnapshot,
  phoenixDate,
  validateDailyDigestNarrative,
} from "./daily-digest";

describe("daily digest", () => {
  test("builds the phone-sized queue, signal, review, and budget summary", () => {
    const snapshot = buildDailyDigestSnapshot(
      {
        drafts: [
          { status: "pending_review" },
          { status: "approved" },
        ],
        events: [
          { occurredAt: new Date("2026-07-09T08:00:00.000Z"), type: "reply_detected" },
          { occurredAt: new Date("2026-07-09T09:00:00.000Z"), type: "resume_click" },
        ],
        reviews: [{ createdAt: new Date("2026-07-09T07:00:00.000Z"), verdict: "reject" }],
        runs: [{ costUsd: "3.25", createdAt: new Date("2026-07-09T06:00:00.000Z") }],
        settings: { dailySendCap: 8 },
        tasks: [
          { status: "queued" },
          { status: "human_flagged" },
          { status: "approved" },
        ],
        touches: [
          { direction: "outbound", sentAt: new Date("2026-07-09T13:30:00.000Z") },
          { direction: "inbound", sentAt: new Date("2026-07-09T13:45:00.000Z") },
        ],
      },
      new Date("2026-07-09T14:00:00.000Z"),
      10,
    );

    expect(snapshot).toEqual({
      date: "2026-07-09",
      queue: { approved: 1, attention: 1, pendingDrafts: 1, queued: 1 },
      sends: { cap: 8, sent: 1 },
      signals: { replies: 1, resumeClicks: 1 },
      budget: { exceeded: false, limit: 10, spent: 3.25 },
    });
  });

  test("requires exactly three concise sentences from the Manager", () => {
    expect(
      validateDailyDigestNarrative({
        narrative: "One draft is waiting. One reply arrived. Spend remains below budget.",
      }),
    ).toEqual({
      narrative: "One draft is waiting. One reply arrived. Spend remains below budget.",
    });

    expect(() =>
      validateDailyDigestNarrative({ narrative: "Only one sentence." }),
    ).toThrow("exactly three sentences");
  });

  test("uses Phoenix's day boundary for the morning digest", () => {
    expect(phoenixDate(new Date("2026-07-10T06:30:00.000Z"))).toBe("2026-07-09");
  });
});
