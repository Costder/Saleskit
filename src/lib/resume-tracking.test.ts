import { describe, expect, test } from "vitest";
import { createResumeClickEvent, trackedResumeRedirect } from "./resume-tracking";

const leadId = "8fcd6268-8fd6-4e7b-8772-1b9a102c3b46";

describe("tracked resume links", () => {
  test("creates a resume_click event without retaining IP address", () => {
    const event = createResumeClickEvent({
      leadId,
      occurredAt: new Date("2026-07-09T15:00:00.000Z"),
      referer: "https://example.com/thread",
      userAgent: "Mozilla/5.0",
      country: "US",
      region: "AZ",
      ipAddress: "203.0.113.10",
    });

    expect(event).toEqual({
      leadId,
      type: "resume_click",
      occurredAt: new Date("2026-07-09T15:00:00.000Z"),
      metadata: {
        referer: "https://example.com/thread",
        userAgent: "Mozilla/5.0",
        coarseGeo: {
          country: "US",
          region: "AZ",
        },
      },
    });
    expect(JSON.stringify(event.metadata)).not.toContain("203.0.113.10");
  });

  test("redirects tracked links to canonical resume route", () => {
    expect(trackedResumeRedirect("https://jobpilot.vercel.app/r/lead-1")).toBe(
      "https://jobpilot.vercel.app/resume",
    );
  });
});
