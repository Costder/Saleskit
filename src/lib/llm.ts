import { estimateLlmCost } from "./cost";
import type { CostSource, UsageSource } from "./usage-analysis";

export type LlmTier = "director" | "manager" | "worker";
export type LlmProvider = "codex_local" | "openai" | "openrouter";

export type LlmMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export type AgentRunRecord = {
  job: string;
  tier: LlmTier;
  model: string;
  provider: LlmProvider;
  promptTokens: number;
  completionTokens: number;
  promptChars: number;
  maxOutputTokens: number;
  usageSource: UsageSource;
  costSource: CostSource;
  costUsd: number;
  latencyMs: number;
  status: "success" | "failed";
  error?: string;
};

type ProviderUsage = {
  input_tokens?: number;
  output_tokens?: number;
  prompt_tokens?: number;
  completion_tokens?: number;
  cost?: number;
};

type OpenRouterChoice = {
  message?: {
    content?: string;
  };
};

type OpenRouterResponse = {
  choices?: OpenRouterChoice[];
  usage?: ProviderUsage;
};

type OpenAiResponsesResponse = {
  output_text?: string;
  usage?: ProviderUsage;
};

export type CodexLocalRun = {
  content: string;
  usage?: {
    completionTokens: number;
    promptTokens: number;
  };
};

export type CallLlmInput = {
  apiKey?: string;
  model: string;
  job: string;
  tier: LlmTier;
  messages: LlmMessage[];
  provider?: LlmProvider;
  maxOutputTokens?: number;
  fetcher?: typeof fetch;
  runCodexLocal?: (input: {
    maxOutputTokens?: number;
    messages: LlmMessage[];
    model: string;
  }) => Promise<CodexLocalRun>;
  recordRun: (record: AgentRunRecord) => Promise<void>;
  now?: () => number;
  elapsedMs?: (startedAt: number) => number;
};

export type CallLlmResult = {
  content: string;
  usage: {
    promptTokens: number;
    completionTokens: number;
    costUsd: number;
  };
};

const DEFAULT_MAX_PROMPT_CHARS = 60_000;

function normalizedOutputTokenBudget(maxOutputTokens: number | undefined): number {
  return maxOutputTokens === undefined ? 0 : Math.max(1, Math.floor(maxOutputTokens));
}

function promptCharacterCount(messages: readonly LlmMessage[]): number {
  return messages.reduce((total, message) => total + message.content.length, 0);
}

export function maxPromptChars(
  env: { LLM_MAX_PROMPT_CHARS?: string },
): number {
  const configured = Number.parseInt(env.LLM_MAX_PROMPT_CHARS ?? "", 10);
  return Number.isFinite(configured) && configured > 0 ? configured : DEFAULT_MAX_PROMPT_CHARS;
}

function asOpenRouterResponse(value: unknown): OpenRouterResponse {
  if (typeof value !== "object" || value === null) {
    throw new Error("OpenRouter response was not an object");
  }

  return value as OpenRouterResponse;
}

function asOpenAiResponsesResponse(value: unknown): OpenAiResponsesResponse {
  if (typeof value !== "object" || value === null) {
    throw new Error("OpenAI Responses response was not an object");
  }

  return value as OpenAiResponsesResponse;
}

function requiredApiKey(provider: Exclude<LlmProvider, "codex_local">, apiKey: string | undefined): string {
  if (apiKey) return apiKey;
  return provider === "openai"
    ? (() => { throw new Error("OPENAI_API_KEY is required for OpenAI LLM jobs"); })()
    : (() => { throw new Error("OPENROUTER_API_KEY is required for LLM jobs"); })();
}

export async function callLlmWithUsage({
  apiKey,
  model,
  job,
  tier,
  messages,
  provider = "openrouter",
  maxOutputTokens,
  fetcher = fetch,
  runCodexLocal,
  recordRun,
  now = Date.now,
  elapsedMs = (startedAt) => Date.now() - startedAt,
}: CallLlmInput): Promise<CallLlmResult> {
  const startedAt = now();
  const promptChars = promptCharacterCount(messages);
  const outputTokenBudget = normalizedOutputTokenBudget(maxOutputTokens);
  const promptCharLimit = maxPromptChars({
    LLM_MAX_PROMPT_CHARS: process.env.LLM_MAX_PROMPT_CHARS,
  });

  try {
    if (promptChars > promptCharLimit) {
      throw new Error(
        `LLM prompt is ${promptChars.toLocaleString()} characters, above the ${promptCharLimit.toLocaleString()}-character safety limit`,
      );
    }

    const response = provider === "codex_local"
      ? null
      : await fetcher(
          provider === "openai"
            ? "https://api.openai.com/v1/responses"
            : "https://openrouter.ai/api/v1/chat/completions",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${requiredApiKey(provider, apiKey)}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(
              provider === "openai"
                ? {
                    model,
                    instructions: messages
                      .filter((message) => message.role === "system")
                      .map((message) => message.content)
                      .join("\n\n"),
                    input: messages
                      .filter((message) => message.role !== "system")
                      .map((message) => ({ content: message.content, role: message.role })),
                    max_output_tokens: outputTokenBudget || undefined,
                    store: false,
                  }
                : {
                    model,
                    messages,
                    usage: { include: true },
                    ...(maxOutputTokens === undefined
                      ? {}
                      : { max_tokens: outputTokenBudget }),
                  },
            ),
          },
        );

    if (provider === "codex_local") {
      const localRunner = runCodexLocal ?? (await import("./codex-local")).runLocalCodex;
      const local = await localRunner({ maxOutputTokens, messages, model });
      const content = local.content.trim();
      if (!content) throw new Error("Local Codex did not return a final message");
      const promptTokens = local.usage?.promptTokens ?? 0;
      const completionTokens = local.usage?.completionTokens ?? 0;
      const hasReportedUsage = local.usage !== undefined;
      await recordRun({
        job,
        tier,
        model: `codex-local:${model}`,
        provider,
        promptTokens,
        completionTokens,
        promptChars,
        maxOutputTokens: outputTokenBudget,
        usageSource: hasReportedUsage ? "provider_reported" : "unmetered",
        costSource: "unmetered",
        costUsd: 0,
        latencyMs: elapsedMs(startedAt),
        status: "success",
      });
      return { content, usage: { promptTokens, completionTokens, costUsd: 0 } };
    }

    if (!response?.ok) {
      throw new Error(`${provider === "openai" ? "OpenAI" : "OpenRouter"} request failed with ${response?.status}`);
    }

    const responseData = await response.json();
    const data = provider === "openai"
      ? asOpenAiResponsesResponse(responseData)
      : asOpenRouterResponse(responseData);
    const content = provider === "openai"
      ? (data as OpenAiResponsesResponse).output_text
      : (data as OpenRouterResponse).choices?.[0]?.message?.content;

    if (typeof content !== "string" || !content.trim()) {
      throw new Error(`${provider === "openai" ? "OpenAI Responses" : "OpenRouter"} response did not include message content`);
    }

    const usageData = data.usage;
    const promptTokens = usageData?.input_tokens ?? usageData?.prompt_tokens ?? 0;
    const completionTokens = usageData?.output_tokens ?? usageData?.completion_tokens ?? 0;
    const providerReportedUsage = typeof usageData?.input_tokens === "number" ||
      typeof usageData?.prompt_tokens === "number" ||
      typeof usageData?.output_tokens === "number" ||
      typeof usageData?.completion_tokens === "number";
    const providerReportedCost = typeof usageData?.cost === "number";
    const usage = {
      promptTokens,
      completionTokens,
      costUsd:
        usageData?.cost ??
        estimateLlmCost({ model, promptTokens, completionTokens }),
    };

    await recordRun({
      job,
      tier,
      model,
      provider,
      ...usage,
      promptChars,
      maxOutputTokens: outputTokenBudget,
      usageSource: providerReportedUsage ? "provider_reported" : "unavailable",
      costSource: providerReportedCost ? "provider_reported" : "estimated",
      latencyMs: elapsedMs(startedAt),
      status: "success",
    });

    return {
      content,
      usage,
    };
  } catch (error) {
    await recordRun({
      job,
      tier,
      model,
      provider,
      promptTokens: 0,
      completionTokens: 0,
      promptChars,
      maxOutputTokens: outputTokenBudget,
      usageSource: "unavailable",
      costSource: "unavailable",
      costUsd: 0,
      latencyMs: elapsedMs(startedAt),
      status: "failed",
      error: error instanceof Error ? error.message : "Unknown LLM error",
    });
    throw error;
  }
}
