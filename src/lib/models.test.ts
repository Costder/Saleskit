import { describe, expect, test } from "vitest";
import { modelForTier, modelPriceTable, tierBudgetTargets } from "./models";

describe("model tier registry", () => {
  test("keeps director, manager, and worker models centralized", () => {
    expect(modelForTier("director")).toBeTruthy();
    expect(modelForTier("manager")).toBeTruthy();
    expect(modelForTier("worker")).toBeTruthy();
  });

  test("tracks budget share targets from the spec", () => {
    expect(tierBudgetTargets.director).toBeLessThanOrEqual(0.15);
    expect(tierBudgetTargets.manager).toBeCloseTo(0.35);
    expect(tierBudgetTargets.worker).toBeCloseTo(0.5);
  });

  test("keeps a fallback price table for usage records", () => {
    const model = modelForTier("worker");
    expect(modelPriceTable[model]).toMatchObject({
      inputPerMillion: expect.any(Number),
      outputPerMillion: expect.any(Number),
    });
  });

  test("uses the persisted tier selection unless an environment override is present", () => {
    const configured = {
      director: "openrouter/director-choice",
      manager: "openrouter/manager-choice",
      workers: ["openrouter/worker-choice"],
    };
    const previous = process.env.OPENROUTER_WORKER_MODEL;
    delete process.env.OPENROUTER_WORKER_MODEL;
    try {
      expect(modelForTier("director", configured)).toBe("openrouter/director-choice");
      expect(modelForTier("manager", configured)).toBe("openrouter/manager-choice");
      expect(modelForTier("worker", configured)).toBe("openrouter/worker-choice");
      process.env.OPENROUTER_WORKER_MODEL = "openrouter/worker-override";
      expect(modelForTier("worker", configured)).toBe("openrouter/worker-override");
    } finally {
      if (previous === undefined) delete process.env.OPENROUTER_WORKER_MODEL;
      else process.env.OPENROUTER_WORKER_MODEL = previous;
    }
  });

  test("uses provider-native defaults when switching away from OpenRouter", () => {
    const configured = {
      director: "openrouter/auto:director",
      manager: "openrouter/auto:manager",
      workers: ["openrouter/auto:worker"],
    };
    expect(modelForTier("worker", configured, "openai")).toBe("gpt-5.4-mini");
    expect(modelForTier("manager", configured, "codex_local")).toBe("codex-default");
  });

  test("does not pass cloud overrides to the local Codex CLI", () => {
    const previous = process.env.OPENROUTER_WORKER_MODEL;
    process.env.OPENROUTER_WORKER_MODEL = "openrouter/cloud-only";
    try {
      expect(modelForTier("worker", {
        director: "gpt-5.5",
        manager: "gpt-5.4",
        workers: ["gpt-5.4-mini"],
      }, "codex_local")).toBe("codex-default");
    } finally {
      if (previous === undefined) delete process.env.OPENROUTER_WORKER_MODEL;
      else process.env.OPENROUTER_WORKER_MODEL = previous;
    }
  });
});
