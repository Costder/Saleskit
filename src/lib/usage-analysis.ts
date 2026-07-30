export type UsageSource =
  | "provider_reported"
  | "unmetered"
  | "unavailable"
  | "unknown";

export type CostSource =
  | "provider_reported"
  | "estimated"
  | "unmetered"
  | "unavailable"
  | "unknown";

export type UsageAnalysisRun = {
  completionTokens?: number;
  costSource?: CostSource;
  costUsd: number | string;
  createdAt: Date;
  job: string;
  latencyMs?: number;
  maxOutputTokens?: number;
  model?: string;
  promptChars?: number;
  promptTokens?: number;
  provider?: string;
  status: "failed" | "running" | "success";
  tier: "director" | "manager" | "worker";
  usageSource?: UsageSource;
};

export type UsageAlert = {
  severity: "info" | "warning";
  title: string;
  body: string;
};

export type ModelUsageSummary = {
  completionTokens: number;
  costUsd: number;
  model: string;
  promptTokens: number;
  provider: string;
  runs: number;
  successRate: number;
};

export type UsageAnalysis = {
  alerts: UsageAlert[];
  models: ModelUsageSummary[];
  recommendations: string[];
  totals: {
    completionTokens: number;
    costUsd: number;
    promptChars: number;
    promptTokens: number;
    runs: number;
    unmeteredRuns: number;
  };
  windowLabel: string;
};

const ANALYSIS_WINDOW_DAYS = 30;

function numeric(value: number | string | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function integer(value: number | undefined): number {
  const parsed = value ?? 0;
  return Number.isFinite(parsed) ? Math.max(0, Math.floor(parsed)) : 0;
}

function percent(value: number, total: number): number {
  return total === 0 ? 0 : Math.round((value / total) * 100);
}

function formatTokens(value: number): string {
  return value >= 1_000 ? `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1)}k` : String(value);
}

export function buildUsageAnalysis(
  agentRuns: readonly UsageAnalysisRun[],
  now = new Date(),
): UsageAnalysis {
  const windowStart = new Date(now.getTime() - ANALYSIS_WINDOW_DAYS * 24 * 60 * 60 * 1_000);
  const runs = agentRuns.filter((run) => run.createdAt >= windowStart);
  const totals = runs.reduce(
    (summary, run) => ({
      runs: summary.runs + 1,
      promptTokens: summary.promptTokens + integer(run.promptTokens),
      completionTokens: summary.completionTokens + integer(run.completionTokens),
      promptChars: summary.promptChars + integer(run.promptChars),
      costUsd: summary.costUsd + numeric(run.costUsd),
      unmeteredRuns: summary.unmeteredRuns + (run.costSource === "unmetered" ? 1 : 0),
    }),
    {
      runs: 0,
      promptTokens: 0,
      completionTokens: 0,
      promptChars: 0,
      costUsd: 0,
      unmeteredRuns: 0,
    },
  );

  const modelRows = new Map<string, ModelUsageSummary & { successfulRuns: number }>();
  for (const run of runs) {
    const provider = run.provider || "unknown";
    const model = run.model || "unknown";
    const key = `${provider}:${model}`;
    const summary = modelRows.get(key) ?? {
      provider,
      model,
      runs: 0,
      successfulRuns: 0,
      promptTokens: 0,
      completionTokens: 0,
      costUsd: 0,
      successRate: 0,
    };
    summary.runs += 1;
    summary.successfulRuns += run.status === "success" ? 1 : 0;
    summary.promptTokens += integer(run.promptTokens);
    summary.completionTokens += integer(run.completionTokens);
    summary.costUsd += numeric(run.costUsd);
    modelRows.set(key, summary);
  }

  const models = [...modelRows.values()]
    .map(({ successfulRuns, ...summary }) => ({
      ...summary,
      successRate: percent(successfulRuns, summary.runs),
      costUsd: Number(summary.costUsd.toFixed(6)),
    }))
    .sort((left, right) => right.costUsd - left.costUsd || right.runs - left.runs)
    .slice(0, 5);

  const alerts: UsageAlert[] = [];
  const failedRuns = runs.filter((run) => run.status === "failed");
  if (failedRuns.length > 0) {
    alerts.push({
      severity: "warning",
      title: `${failedRuns.length} failed model call${failedRuns.length === 1 ? "" : "s"}`,
      body: `${percent(failedRuns.length, totals.runs)}% of calls in the last 30 days failed before returning usable output.`,
    });
  }

  const oversizedPrompt = [...runs]
    .filter((run) => integer(run.promptTokens) > 0)
    .sort((left, right) => integer(right.promptTokens) - integer(left.promptTokens))[0];
  if (oversizedPrompt && integer(oversizedPrompt.promptTokens) >= 8_000) {
    alerts.push({
      severity: "warning",
      title: "Large prompt detected",
      body: `${oversizedPrompt.job} used ${formatTokens(integer(oversizedPrompt.promptTokens))} input tokens on ${oversizedPrompt.model || "an unknown model"}.`,
    });
  }

  const outputAtCap = runs.find((run) => {
    const cap = integer(run.maxOutputTokens);
    return cap > 0 && integer(run.completionTokens) >= Math.floor(cap * 0.9);
  });
  if (outputAtCap) {
    const completionTokens = integer(outputAtCap.completionTokens);
    const outputBudget = integer(outputAtCap.maxOutputTokens);
    const exceededBudget = completionTokens > outputBudget;
    alerts.push({
      severity: "warning",
      title: exceededBudget ? "Output budget exceeded" : "Output budget nearly exhausted",
      body: exceededBudget
        ? `${outputAtCap.job} reported ${formatTokens(completionTokens)} output tokens against a ${formatTokens(outputBudget)}-token budget. Review the provider limit and the task cap.`
        : `${outputAtCap.job} used ${formatTokens(completionTokens)} of its ${formatTokens(outputBudget)}-token output budget.`,
    });
  }

  if (totals.unmeteredRuns > 0) {
    alerts.push({
      severity: "info",
      title: `${totals.unmeteredRuns} local Codex run${totals.unmeteredRuns === 1 ? " has" : "s have"} OAuth-only cost`,
      body: "Codex reports token use here, while ChatGPT OAuth does not expose a per-call dollar price.",
    });
  }

  const recommendations: string[] = [];
  const largestModel = models[0];
  if (largestModel && totals.costUsd > 0) {
    recommendations.push(
      `${largestModel.provider}/${largestModel.model} accounts for ${percent(largestModel.costUsd, totals.costUsd)}% of tracked spend; review its job assignments before changing all tiers.`,
    );
  }
  if (totals.promptTokens > 0 && totals.completionTokens > totals.promptTokens * 0.5) {
    recommendations.push(
      `Output is ${percent(totals.completionTokens, totals.promptTokens + totals.completionTokens)}% of metered tokens; tighten JSON schemas or lower task output budgets where full prose is not needed.`,
    );
  }
  if (oversizedPrompt) {
    recommendations.push(
      `Audit ${oversizedPrompt.job}'s research packet first; it is the largest observed input and likely the best prompt-compression target.`,
    );
  }
  if (recommendations.length === 0) {
    recommendations.push(
      "No metered usage is available yet. Run a provider-backed job, then use this view to identify the largest model and prompt driver.",
    );
  }

  return {
    windowLabel: `Last ${ANALYSIS_WINDOW_DAYS} days`,
    totals: {
      ...totals,
      costUsd: Number(totals.costUsd.toFixed(6)),
    },
    models,
    alerts: alerts.slice(0, 4),
    recommendations: recommendations.slice(0, 3),
  };
}
