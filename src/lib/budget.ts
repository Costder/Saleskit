export type LlmSpendRun = {
  costUsd: number | string;
  createdAt: Date;
};

function monthStartUtc(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

function nextMonthStartUtc(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1));
}

export function monthlyBudgetLimitUsd(
  env: Partial<Pick<NodeJS.ProcessEnv, "LLM_MONTHLY_BUDGET_USD">>,
): number {
  const parsed = Number(env.LLM_MONTHLY_BUDGET_USD ?? 10);

  return Number.isFinite(parsed) && parsed > 0 ? parsed : 10;
}

export function monthlySpendUsd({
  now,
  runs,
}: {
  now: Date;
  runs: readonly LlmSpendRun[];
}): number {
  const start = monthStartUtc(now);
  const end = nextMonthStartUtc(now);
  const spend = runs
    .filter((run) => run.createdAt >= start && run.createdAt < end)
    .reduce((total, run) => total + Number(run.costUsd), 0);

  return Number(spend.toFixed(6));
}

export function isMonthlyBudgetExceeded({
  budgetUsd,
  now,
  runs,
}: {
  budgetUsd: number;
  now: Date;
  runs: readonly LlmSpendRun[];
}): boolean {
  return monthlySpendUsd({ now, runs }) >= budgetUsd;
}
