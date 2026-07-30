import { describe, expect, test } from "vitest";
import { shouldQualifyLead, qualificationCount } from "./qualification";
import type { Qualification } from "./types";

const qualifiedSignals: Qualification = {
  pain: { value: true, note: "Needs agent evaluation." },
  buyer: { value: true, note: "Founder is hiring directly." },
  fit: { value: true, note: "Matches AI infra work." },
  timing: { value: false, note: "No urgency stated." },
};

describe("qualification gating", () => {
  test("counts true qualification booleans deterministically", () => {
    expect(qualificationCount(qualifiedSignals)).toBe(3);
  });

  test("qualifies only score >= 7 with at least 3 true signals", () => {
    expect(shouldQualifyLead({ score: 7, qualification: qualifiedSignals })).toBe(
      true,
    );
    expect(shouldQualifyLead({ score: 6, qualification: qualifiedSignals })).toBe(
      false,
    );
    expect(
      shouldQualifyLead({
        score: 8,
        qualification: {
          ...qualifiedSignals,
          fit: { value: false, note: "No stack overlap." },
        },
      }),
    ).toBe(false);
  });
});
