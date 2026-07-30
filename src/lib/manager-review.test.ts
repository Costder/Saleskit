import { describe, expect, test } from "vitest";
import { parseManagerReview } from "./manager-review";

describe("manager review output", () => {
  test("accepts a structured pass verdict with rubric evidence", () => {
    expect(
      parseManagerReview({
        verdict: "pass",
        rubric_scores: {
          evidence_quality: { pass: true, reason: "Each adjustment cites source text." },
          decision_consistency: { pass: true, reason: "Score and signals agree." },
        },
        fix_instructions: null,
      }),
    ).toEqual({
      verdict: "pass",
      rubric_scores: {
        evidence_quality: { pass: true, reason: "Each adjustment cites source text." },
        decision_consistency: { pass: true, reason: "Score and signals agree." },
      },
      fix_instructions: null,
    });
  });

  test("requires concrete instructions when a worker must rework", () => {
    expect(() =>
      parseManagerReview({
        verdict: "rework",
        rubric_scores: {
          evidence_quality: { pass: false, reason: "Rationale has no source evidence." },
        },
        fix_instructions: null,
      }),
    ).toThrow("fix instructions");
  });
});
