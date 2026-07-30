import { describe, expect, test } from "vitest";
import {
  buildDirectorWeeklyPacket,
  detectDirectorTriggers,
  summarizeGoldenEval,
  type GoldenEvalResult,
} from "./director";

describe("director tier primitives", () => {
  test("detects code-owned director and human escalation triggers", () => {
    expect(
      detectDirectorTriggers({
        failedReviewCount: 2,
        score: 6,
        timing: true,
        replyRateThisWeek: 0.1,
        trailingReplyRate: 0.25,
        sendsThisWeek: 12,
        consecutiveJobFailures: 2,
        spendRatio: 0.82,
        goldenEvalDropRatio: 0.2,
      }),
    ).toEqual([
      { target: "director", reason: "task_failed_review_twice" },
      { target: "director", reason: "borderline_timing_lead" },
      { target: "director", reason: "reply_rate_anomaly" },
      { target: "human", reason: "scheduled_job_failed_twice" },
      { target: "human", reason: "monthly_spend_above_80_percent" },
      { target: "director_and_human", reason: "golden_eval_regression" },
    ]);
  });

  test("summarizes golden eval pass rate and regression from baseline", () => {
    const results: GoldenEvalResult[] = [
      { fixtureId: "score-1", agent: "scorer", passed: true },
      { fixtureId: "score-2", agent: "scorer", passed: false },
      { fixtureId: "draft-1", agent: "drafter", passed: true },
    ];

    expect(
      summarizeGoldenEval({
        baselinePassRate: 0.9,
        results,
      }),
    ).toEqual({
      total: 3,
      passed: 2,
      passRate: 0.666667,
      dropRatio: 0.233333,
      regression: true,
      byAgent: {
        drafter: { total: 1, passed: 1, passRate: 1 },
        scorer: { total: 2, passed: 1, passRate: 0.5 },
      },
    });
  });

  test("builds a compact weekly packet for director review", () => {
    expect(
      buildDirectorWeeklyPacket({
        weekStart: "2026-07-05",
        weekEnd: "2026-07-12",
        funnel: {
          prospects: 10,
          qualified: 6,
          inSequence: 4,
          replied: 2,
          meetingBooked: 1,
        },
        templateStats: [
          { templateKey: "step-1-teardown", sends: 10, replies: 3 },
        ],
        reviewFailures: [
          { taskType: "draft", reason: "unsupported claim", count: 2 },
        ],
        spendUsd: 4.25,
        goldenEval: {
          total: 3,
          passed: 2,
          passRate: 0.666667,
          dropRatio: 0.233333,
          regression: true,
          byAgent: {
            scorer: { total: 2, passed: 1, passRate: 0.5 },
          },
        },
      }),
    ).toEqual({
      week: "2026-07-05..2026-07-12",
      funnel: "10 prospects, 6 qualified, 4 in sequence, 2 replied, 1 booked",
      bestTemplate: "step-1-teardown: 30.0% replies",
      reviewFailures: "draft: unsupported claim (2)",
      spendUsd: 4.25,
      goldenEval: "66.7% pass rate, regression: yes",
      recommendationLimit: 3,
    });
  });
});
