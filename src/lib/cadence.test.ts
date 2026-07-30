import { describe, expect, test } from "vitest";
import { nextSequenceDate, reviveDate } from "./cadence";

describe("cadence date math", () => {
  test("uses configurable day offsets for sequence steps", () => {
    const sentAt = "2026-07-09";
    const offsets = [0, 3, 8, 18];

    expect(nextSequenceDate({ currentStep: 1, fromDate: sentAt, offsets })).toBe(
      "2026-07-12",
    );
    expect(nextSequenceDate({ currentStep: 2, fromDate: sentAt, offsets })).toBe(
      "2026-07-17",
    );
    expect(nextSequenceDate({ currentStep: 3, fromDate: sentAt, offsets })).toBe(
      "2026-07-27",
    );
  });

  test("sets closed-lost revival to 45 days after today", () => {
    expect(reviveDate("2026-07-09")).toBe("2026-08-23");
  });

  test("rejects invalid sequence steps", () => {
    expect(() =>
      nextSequenceDate({
        currentStep: 4,
        fromDate: "2026-07-09",
        offsets: [0, 3, 8, 18],
      }),
    ).toThrow("No next sequence step");
  });
});
