import type { LlmProvider, LlmTier } from "./llm";

export type ModelPricing = {
  inputPerMillion: number;
  outputPerMillion: number;
};

export type ConfiguredModelChoices = {
  director: string;
  manager: string;
  workers: string[];
};

export const defaultModels: Record<LlmTier, string> = {
  director: "openrouter/auto:director",
  manager: "openrouter/auto:manager",
  worker: "openrouter/auto:worker",
};

export const providerDefaultModels: Record<LlmProvider, Record<LlmTier, string>> = {
  codex_local: {
    director: "codex-default",
    manager: "codex-default",
    worker: "codex-default",
  },
  openai: {
    director: "gpt-5.5",
    manager: "gpt-5.4",
    worker: "gpt-5.4-mini",
  },
  openrouter: defaultModels,
};

export const tierBudgetTargets: Record<LlmTier, number> = {
  director: 0.15,
  manager: 0.35,
  worker: 0.5,
};

export const modelPriceTable: Record<string, ModelPricing> = {
  "gpt-5.3-codex": {
    inputPerMillion: 1.75,
    outputPerMillion: 14,
  },
  "gpt-5.4": {
    inputPerMillion: 2.5,
    outputPerMillion: 15,
  },
  "gpt-5.4-mini": {
    inputPerMillion: 0.75,
    outputPerMillion: 4.5,
  },
  "gpt-5.5": {
    inputPerMillion: 5,
    outputPerMillion: 30,
  },
  "openrouter/auto:director": {
    inputPerMillion: 15,
    outputPerMillion: 75,
  },
  "openrouter/auto:manager": {
    inputPerMillion: 3,
    outputPerMillion: 15,
  },
  "openrouter/auto:worker": {
    inputPerMillion: 0.8,
    outputPerMillion: 4,
  },
};

export function modelForTier(
  tier: LlmTier,
  configuredModels?: ConfiguredModelChoices | null,
  provider: LlmProvider = "openrouter",
): string {
  if (provider === "codex_local") {
    return providerDefaultModels.codex_local[tier];
  }

  const envKey = `OPENROUTER_${tier.toUpperCase()}_MODEL`;
  const configured = tier === "worker"
    ? configuredModels?.workers.find((model) => model.trim())
    : configuredModels?.[tier];
  const configuredModel = configured?.trim();
  const isCompatibleConfiguredModel = configuredModel &&
    (provider === "openrouter" || !configuredModel.startsWith("openrouter/"));
  return process.env[envKey] ??
    (isCompatibleConfiguredModel ? configuredModel : providerDefaultModels[provider][tier]);
}
