import { describe, expect, test } from "vitest";
import {
  directorArtifactRef,
  parseDirectorReportContent,
  parseGoldenEvalArtifact,
} from "./system-artifacts";

describe("system artifacts", () => {
  test("validates bounded Director reports and requires approval", () => {
    const report = parseDirectorReportContent(JSON.stringify({
      summary: "Replies improved.",
      working: ["Specific hooks"],
      leaking: ["Late follow-up"],
      recommendations: [{ title: "Refresh step 1", rationale: "Higher replies", action: "Update the rubric", approvalRequired: true }],
    }));
    expect(report.recommendations).toHaveLength(1);
    expect(report.decisions).toEqual({});
    expect(() => parseDirectorReportContent(JSON.stringify({ summary: "x", working: [], leaking: [], recommendations: [{ title: "x", rationale: "x", action: "x", approvalRequired: false }] }))).toThrow();
  });

  test("uses a stable period key", () => {
    expect(directorArtifactRef(new Date("2026-07-06T00:00:00Z"), new Date("2026-07-12T00:00:00Z"))).toBe("director-report:2026-07-06:2026-07-12");
  });

  test("persists a complete Manager-graded golden evaluation artifact", () => {
    expect(
      parseGoldenEvalArtifact({
        managerVerdict: "pass",
        passRate: 1,
        passed: 1,
        results: [{ agent: "scorer", fixtureId: "score-1", passed: true, reason: "Score matches label." }],
        total: 1,
      }),
    ).toEqual(expect.objectContaining({ managerVerdict: "pass", total: 1 }));
    expect(() =>
      parseGoldenEvalArtifact({
        managerVerdict: "pass",
        passRate: 1,
        passed: 2,
        results: [{ agent: "scorer", fixtureId: "score-1", passed: true, reason: "ok" }],
        total: 1,
      }),
    ).toThrow("golden artifact counts");
  });
});
