export type DirectorTriggerReason =
  | "borderline_timing_lead"
  | "golden_eval_regression"
  | "monthly_spend_above_80_percent"
  | "reply_rate_anomaly"
  | "scheduled_job_failed_twice"
  | "task_failed_review_twice";

export type DirectorTrigger = {
  target: "director" | "director_and_human" | "human";
  reason: DirectorTriggerReason;
};

export type GoldenEvalResult = {
  fixtureId: string;
  agent: string;
  passed: boolean;
};

export type GoldenEvalSummary = {
  total: number;
  passed: number;
  passRate: number;
  dropRatio: number;
  regression: boolean;
  byAgent: Record<string, { total: number; passed: number; passRate: number }>;
};

export type DirectorWeeklyPacketInput = {
  weekStart: string;
  weekEnd: string;
  funnel: {
    prospects: number;
    qualified: number;
    inSequence: number;
    replied: number;
    meetingBooked: number;
  };
  templateStats: Array<{
    templateKey: string;
    sends: number;
    replies: number;
  }>;
  reviewFailures: Array<{
    taskType: string;
    reason: string;
    count: number;
  }>;
  spendUsd: number;
  goldenEval: GoldenEvalSummary;
};

export type DirectorWeeklyPacket = {
  week: string;
  funnel: string;
  bestTemplate: string;
  reviewFailures: string;
  spendUsd: number;
  goldenEval: string;
  recommendationLimit: 3;
};

function rounded(value: number): number {
  return Number(value.toFixed(6));
}

export function detectDirectorTriggers({
  consecutiveJobFailures,
  failedReviewCount,
  goldenEvalDropRatio,
  replyRateThisWeek,
  score,
  sendsThisWeek,
  spendRatio,
  timing,
  trailingReplyRate,
}: {
  consecutiveJobFailures: number;
  failedReviewCount: number;
  goldenEvalDropRatio: number;
  replyRateThisWeek: number;
  score: number | null;
  sendsThisWeek: number;
  spendRatio: number;
  timing: boolean;
  trailingReplyRate: number;
}): DirectorTrigger[] {
  const triggers: DirectorTrigger[] = [];

  if (failedReviewCount >= 2) {
    triggers.push({ target: "director", reason: "task_failed_review_twice" });
  }

  if (score === 6 && timing) {
    triggers.push({ target: "director", reason: "borderline_timing_lead" });
  }

  if (
    sendsThisWeek >= 10 &&
    trailingReplyRate > 0 &&
    replyRateThisWeek < trailingReplyRate * 0.5
  ) {
    triggers.push({ target: "director", reason: "reply_rate_anomaly" });
  }

  if (consecutiveJobFailures >= 2) {
    triggers.push({ target: "human", reason: "scheduled_job_failed_twice" });
  }

  if (spendRatio > 0.8) {
    triggers.push({ target: "human", reason: "monthly_spend_above_80_percent" });
  }

  if (goldenEvalDropRatio >= 0.15) {
    triggers.push({
      target: "director_and_human",
      reason: "golden_eval_regression",
    });
  }

  return triggers;
}

export function summarizeGoldenEval({
  baselinePassRate,
  results,
}: {
  baselinePassRate: number;
  results: readonly GoldenEvalResult[];
}): GoldenEvalSummary {
  const total = results.length;
  const passed = results.filter((result) => result.passed).length;
  const passRate = total === 0 ? 0 : rounded(passed / total);
  const byAgent: GoldenEvalSummary["byAgent"] = {};

  for (const result of results) {
    byAgent[result.agent] ??= { total: 0, passed: 0, passRate: 0 };
    byAgent[result.agent].total += 1;
    byAgent[result.agent].passed += result.passed ? 1 : 0;
  }

  for (const agent of Object.keys(byAgent)) {
    const summary = byAgent[agent];
    summary.passRate =
      summary.total === 0 ? 0 : rounded(summary.passed / summary.total);
  }

  const dropRatio = rounded(Math.max(0, baselinePassRate - passRate));

  return {
    total,
    passed,
    passRate,
    dropRatio,
    regression: dropRatio >= 0.15,
    byAgent: Object.fromEntries(
      Object.entries(byAgent).sort(([left], [right]) => left.localeCompare(right)),
    ),
  };
}

function bestTemplateLine(
  templateStats: DirectorWeeklyPacketInput["templateStats"],
): string {
  const best = [...templateStats]
    .filter((template) => template.sends > 0)
    .sort(
      (left, right) =>
        right.replies / right.sends - left.replies / left.sends,
    )[0];

  if (!best) {
    return "no template sends";
  }

  return `${best.templateKey}: ${((best.replies / best.sends) * 100).toFixed(
    1,
  )}% replies`;
}

export function buildDirectorWeeklyPacket(
  input: DirectorWeeklyPacketInput,
): DirectorWeeklyPacket {
  return {
    week: `${input.weekStart}..${input.weekEnd}`,
    funnel: `${input.funnel.prospects} prospects, ${input.funnel.qualified} qualified, ${input.funnel.inSequence} in sequence, ${input.funnel.replied} replied, ${input.funnel.meetingBooked} booked`,
    bestTemplate: bestTemplateLine(input.templateStats),
    reviewFailures:
      input.reviewFailures.length === 0
        ? "none"
        : input.reviewFailures
            .map(
              (failure) =>
                `${failure.taskType}: ${failure.reason} (${failure.count})`,
            )
            .join("; "),
    spendUsd: input.spendUsd,
    goldenEval: `${(input.goldenEval.passRate * 100).toFixed(
      1,
    )}% pass rate, regression: ${input.goldenEval.regression ? "yes" : "no"}`,
    recommendationLimit: 3,
  };
}
