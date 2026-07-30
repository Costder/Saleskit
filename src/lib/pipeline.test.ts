import { describe, expect, test } from "vitest";
import { transitionLead } from "./pipeline";
import type { LeadPipelineState, Qualification } from "./types";

const at = "2026-07-09T15:00:00.000Z";

const qualification: Qualification = {
  pain: { value: true, note: "Agent infra pain." },
  buyer: { value: true, note: "Founder led." },
  fit: { value: true, note: "Next and Postgres overlap." },
  timing: { value: false, note: "No immediate timing." },
};

const baseLead: LeadPipelineState = {
  id: "lead-1",
  stage: "prospect",
  score: 7,
  qualification,
  sequenceStep: 0,
  reviveCount: 0,
  nextTouchDate: null,
  reviveAt: null,
};

describe("transitionLead", () => {
  test("promotes a scored prospect to qualified when score gate passes", () => {
    const result = transitionLead(baseLead, {
      type: "score_completed",
      at,
    });

    expect(result.lead.stage).toBe("qualified");
    expect(result.event).toMatchObject({
      leadId: "lead-1",
      type: "stage_change",
      occurredAt: at,
      metadata: { from: "prospect", to: "qualified" },
    });
  });

  test("moves failed qualification to nurture with a stage-change event", () => {
    const result = transitionLead(
      {
        ...baseLead,
        score: 8,
        qualification: {
          ...qualification,
          fit: { value: false, note: "No overlap." },
        },
      },
      { type: "score_completed", at },
    );

    expect(result.lead.stage).toBe("nurture");
    expect(result.event.metadata).toMatchObject({
      from: "prospect",
      to: "nurture",
    });
  });

  test("draft approval starts the sequence and schedules the first touch", () => {
    const result = transitionLead(
      { ...baseLead, stage: "qualified" },
      { type: "draft_approved", at, today: "2026-07-09" },
    );

    expect(result.lead.stage).toBe("in_sequence");
    expect(result.lead.sequenceStep).toBe(1);
    expect(result.lead.nextTouchDate).toBe("2026-07-09");
  });

  test("reply detection moves an in-sequence lead to replied", () => {
    const result = transitionLead(
      { ...baseLead, stage: "in_sequence", sequenceStep: 1 },
      { type: "reply_detected", at },
    );

    expect(result.lead.stage).toBe("replied");
  });

  test("calendar language from scanner flags but does not book a meeting", () => {
    const result = transitionLead(
      { ...baseLead, stage: "replied" },
      { type: "calendar_language_detected", at },
    );

    expect(result.lead.stage).toBe("replied");
    expect(result.event.type).toBe("call_booked");
    expect(result.event.metadata).toMatchObject({ flaggedOnly: true });
  });

  test("user action books a meeting from replied", () => {
    const result = transitionLead(
      { ...baseLead, stage: "replied" },
      { type: "user_marked_meeting_booked", at },
    );

    expect(result.lead.stage).toBe("meeting_booked");
  });

  test("closing lost sets revive date 45 days out", () => {
    const result = transitionLead(
      { ...baseLead, stage: "in_sequence" },
      { type: "close_lost", at, today: "2026-07-09" },
    );

    expect(result.lead.stage).toBe("closed_lost");
    expect(result.lead.reviveAt).toBe("2026-08-23");
  });

  test("revives closed-lost leads once when revive date passes", () => {
    const result = transitionLead(
      {
        ...baseLead,
        stage: "closed_lost",
        reviveAt: "2026-07-09",
        reviveCount: 0,
      },
      { type: "revive_due", at, today: "2026-07-10" },
    );

    expect(result.lead.stage).toBe("prospect");
    expect(result.lead.score).toBeNull();
    expect(result.lead.qualification).toEqual({
      pain: { value: false, note: "re-score required after revival" },
      buyer: { value: false, note: "re-score required after revival" },
      fit: { value: false, note: "re-score required after revival" },
      timing: { value: false, note: "re-score required after revival" },
    });
    expect(result.lead.reviveCount).toBe(1);
    expect(result.lead.reviveAt).toBeNull();
  });

  test("rejects illegal stage jumps", () => {
    expect(() =>
      transitionLead(baseLead, { type: "user_marked_meeting_booked", at }),
    ).toThrow("Illegal transition");
  });
});
