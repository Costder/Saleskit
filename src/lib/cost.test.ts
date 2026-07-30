import { describe, expect, test } from "vitest";
import { estimateLlmCost } from "./cost";

describe("LLM cost fallback", () => {
  test("computes fallback cost from the model price table", () => {
    expect(
      estimateLlmCost({
        model: "openrouter/auto:worker",
        promptTokens: 1_000_000,
        completionTokens: 500_000,
      }),
    ).toBe(2.8);
  });

  test("returns zero for unknown models instead of inventing prices", () => {
    expect(
      estimateLlmCost({
        model: "unknown/model",
        promptTokens: 1_000_000,
        completionTokens: 1_000_000,
      }),
    ).toBe(0);
  });
});
