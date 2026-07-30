import { describe, expect, test } from "vitest";
import {
  isMonthlyBudgetExceeded,
  monthlyBudgetLimitUsd,
  monthlySpendUsd,
} from "./budget";

describe("LLM budget helpers", () => {
  test("uses a 10 dollar default budget and accepts env overrides", () => {
    expect(monthlyBudgetLimitUsd({})).toBe(10);
    expect(monthlyBudgetLimitUsd({ LLM_MONTHLY_BUDGET_USD: "25.50" })).toBe(
      25.5,
    );
  });

  test("sums only current UTC month spend", () => {
    expect(
      monthlySpendUsd({
        now: new Date("2026-07-09T12:00:00.000Z"),
        runs: [
          { costUsd: "3.25", createdAt: new Date("2026-07-01T00:00:00.000Z") },
          { costUsd: 2, createdAt: new Date("2026-07-31T23:59:59.000Z") },
          { costUsd: "99", createdAt: new Date("2026-06-30T23:59:59.000Z") },
        ],
      }),
    ).toBe(5.25);
  });

  test("marks budget exceeded when current spend reaches the limit", () => {
    expect(
      isMonthlyBudgetExceeded({
        budgetUsd: 5,
        now: new Date("2026-07-09T12:00:00.000Z"),
        runs: [
          { costUsd: "2.50", createdAt: new Date("2026-07-02T00:00:00.000Z") },
          { costUsd: "2.50", createdAt: new Date("2026-07-03T00:00:00.000Z") },
        ],
      }),
    ).toBe(true);
  });
});
