import { describe, expect, test } from "vitest";
import { buildUsageAnalysis } from "./usage-analysis";

const now = new Date("2026-07-10T12:00:00.000Z");

describe("usage analysis", () => {
  test("attributes usage to provider and model and surfaces concrete optimization signals", () => {
    const analysis = buildUsageAnalysis([
      {
        provider: "openai",
        model: "gpt-5.4-mini",
        job: "brief-builder",
        tier: "worker",
        status: "success",
        promptTokens: 9_000,
        completionTokens: 950,
        promptChars: 36_000,
        maxOutputTokens: 1_000,
        usageSource: "provider_reported",
        costSource: "estimated",
        costUsd: "0.11",
        latencyMs: 220,
        createdAt: new Date("2026-07-09T12:00:00.000Z"),
      },
      {
        provider: "openai",
        model: "gpt-5.4-mini",
        job: "brief-builder",
        tier: "worker",
        status: "failed",
        promptTokens: 0,
        completionTokens: 0,
        promptChars: 100,
        maxOutputTokens: 1_000,
        usageSource: "unavailable",
        costSource: "unavailable",
        costUsd: "0",
        latencyMs: 30,
        createdAt: new Date("2026-07-09T11:00:00.000Z"),
      },
      {
        provider: "codex_local",
        model: "codex-local:codex-default",
        job: "score",
        tier: "worker",
        status: "success",
        promptTokens: 0,
        completionTokens: 0,
        promptChars: 2_000,
        maxOutputTokens: 500,
        usageSource: "unmetered",
        costSource: "unmetered",
        costUsd: "0",
        latencyMs: 4_000,
        createdAt: new Date("2026-07-08T11:00:00.000Z"),
      },
      {
        provider: "openai",
        model: "gpt-5.4-mini",
        job: "old-run",
        tier: "worker",
        status: "success",
        costUsd: "5",
        createdAt: new Date("2026-05-01T12:00:00.000Z"),
      },
    ], now);

    expect(analysis.totals).toEqual({
      runs: 3,
      promptTokens: 9_000,
      completionTokens: 950,
      promptChars: 38_100,
      costUsd: 0.11,
      unmeteredRuns: 1,
    });
    expect(analysis.models[0]).toMatchObject({
      provider: "openai",
      model: "gpt-5.4-mini",
      runs: 2,
      successRate: 50,
      promptTokens: 9_000,
      completionTokens: 950,
      costUsd: 0.11,
    });
    expect(analysis.alerts.map((alert) => alert.title)).toEqual(expect.arrayContaining([
      "1 failed model call",
      "Large prompt detected",
      "Output budget nearly exhausted",
      "1 local Codex run has OAuth-only cost",
    ]));
    expect(analysis.recommendations.join(" ")).toContain("brief-builder");
  });

  test("keeps empty telemetry actionable", () => {
    const analysis = buildUsageAnalysis([], now);

    expect(analysis.models).toEqual([]);
    expect(analysis.recommendations).toEqual([
      "No metered usage is available yet. Run a provider-backed job, then use this view to identify the largest model and prompt driver.",
    ]);
  });

  test("describes provider-reported output above the configured budget accurately", () => {
    const analysis = buildUsageAnalysis([
      {
        completionTokens: 576,
        costSource: "unmetered",
        costUsd: "0",
        createdAt: now,
        job: "research",
        maxOutputTokens: 434,
        model: "codex-default",
        promptChars: 1_000,
        promptTokens: 250,
        provider: "codex_local",
        status: "success",
        tier: "worker",
      },
    ], now);

    expect(analysis.alerts).toEqual(expect.arrayContaining([
      expect.objectContaining({
        title: "Output budget exceeded",
        body: expect.stringContaining("576 output tokens against a 434-token budget"),
      }),
    ]));
  });
});
