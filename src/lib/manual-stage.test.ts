import { describe, expect, test } from "vitest";
import { manualStagePatch } from "./manual-stage";

const now = new Date("2026-07-10T15:00:00.000Z");

describe("manualStagePatch", () => {
  test("does not let a manual move start outreach without a logged first touch", () => {
    expect(() =>
      manualStagePatch({ from: "qualified", now, to: "in_sequence" }),
    ).toThrow("Log a sent step-1 draft");
  });

  test("clears cadence scheduling and sets a Phoenix revival date when closing a lead", () => {
    expect(
      manualStagePatch({ from: "in_sequence", now, to: "closed_lost" }),
    ).toEqual({
      nextTouchDate: null,
      reviveAt: new Date("2026-08-24T00:00:00.000Z"),
    });
  });

  test("resets sequence state when returning a lead to a pre-outreach stage", () => {
    expect(manualStagePatch({ from: "replied", now, to: "prospect" })).toEqual({
      nextTouchDate: null,
      reviveAt: null,
      sequenceStep: 0,
    });
  });
});
