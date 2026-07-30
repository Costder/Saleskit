import { describe, expect, test, vi } from "vitest";
import { callLlmWithUsage, maxPromptChars } from "./llm";

describe("llm usage wrapper", () => {
  test("requests usage accounting and records an agent run", async () => {
    const fetcher = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) => {
        void _input;
        void _init;
        return (
        Response.json({
        choices: [{ message: { content: "{\"ok\":true}" } }],
        usage: {
          prompt_tokens: 10,
          completion_tokens: 5,
          cost: 0.00012,
        },
        })
        );
      },
    );
    const recordRun = vi.fn(async () => undefined);

    const result = await callLlmWithUsage({
      apiKey: "test-key",
      model: "openrouter/test-small",
      job: "score",
      tier: "worker",
      messages: [{ role: "user", content: "Score this lead." }],
      maxOutputTokens: 321,
      fetcher,
      recordRun,
      now: () => 1000,
      elapsedMs: () => 42,
    });

    expect(fetcher).toHaveBeenCalledWith(
      "https://openrouter.ai/api/v1/chat/completions",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "Bearer test-key",
        }),
      }),
    );
    const requestInit = fetcher.mock.calls[0]?.[1];
    expect(JSON.parse(String(requestInit?.body))).toMatchObject({
      model: "openrouter/test-small",
      max_tokens: 321,
      usage: { include: true },
    });
    expect(recordRun).toHaveBeenCalledWith(
      expect.objectContaining({
        job: "score",
        tier: "worker",
        model: "openrouter/test-small",
        provider: "openrouter",
        promptTokens: 10,
        completionTokens: 5,
        promptChars: "Score this lead.".length,
        maxOutputTokens: 321,
        usageSource: "provider_reported",
        costSource: "provider_reported",
        costUsd: 0.00012,
        latencyMs: 42,
        status: "success",
      }),
    );
    expect(result.content).toBe("{\"ok\":true}");
  });

  test("falls back to local price table when OpenRouter omits cost", async () => {
    const fetcher = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) => {
        void _input;
        void _init;
        return Response.json({
          choices: [{ message: { content: "{\"ok\":true}" } }],
          usage: {
            prompt_tokens: 1_000_000,
            completion_tokens: 500_000,
          },
        });
      },
    );
    const recordRun = vi.fn(async () => undefined);

    await callLlmWithUsage({
      apiKey: "test-key",
      model: "openrouter/auto:worker",
      job: "score",
      tier: "worker",
      messages: [{ role: "user", content: "Score this lead." }],
      fetcher,
      recordRun,
      now: () => 1000,
      elapsedMs: () => 42,
    });

    expect(recordRun).toHaveBeenCalledWith(
      expect.objectContaining({
        costUsd: 2.8,
        costSource: "estimated",
      }),
    );
  });

  test("uses the OpenAI Responses API with isolated instructions and usage accounting", async () => {
    const fetcher = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) => {
        void _input;
        void _init;
        return Response.json({
          output_text: "{\"ok\":true}",
          usage: { input_tokens: 100, output_tokens: 20 },
        });
      },
    );
    const recordRun = vi.fn(async () => undefined);

    const result = await callLlmWithUsage({
      apiKey: "test-key",
      model: "gpt-5.4-mini",
      job: "score",
      tier: "worker",
      provider: "openai",
      messages: [
        { role: "system", content: "Return JSON." },
        { role: "user", content: "Score this lead." },
      ],
      maxOutputTokens: 321,
      fetcher,
      recordRun,
      now: () => 1000,
      elapsedMs: () => 42,
    });

    expect(fetcher).toHaveBeenCalledWith(
      "https://api.openai.com/v1/responses",
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: "Bearer test-key" }),
      }),
    );
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toMatchObject({
      input: [{ content: "Score this lead.", role: "user" }],
      instructions: "Return JSON.",
      max_output_tokens: 321,
      model: "gpt-5.4-mini",
      store: false,
    });
    expect(recordRun).toHaveBeenCalledWith(
      expect.objectContaining({
        promptTokens: 100,
        completionTokens: 20,
        provider: "openai",
        usageSource: "provider_reported",
        costSource: "estimated",
        costUsd: 0.000165,
      }),
    );
    expect(result.content).toBe("{\"ok\":true}");
  });

  test("records local Codex runs without a cloud API key or invented spend", async () => {
    const runCodexLocal = vi.fn(async () => ({ content: "{\"ok\":true}" }));
    const recordRun = vi.fn(async () => undefined);

    await expect(callLlmWithUsage({
      model: "gpt-5.3-codex",
      job: "score",
      tier: "worker",
      provider: "codex_local",
      messages: [{ role: "user", content: "Score this lead." }],
      runCodexLocal,
      recordRun,
      now: () => 1000,
      elapsedMs: () => 42,
    })).resolves.toMatchObject({ content: "{\"ok\":true}" });

    expect(runCodexLocal).toHaveBeenCalledWith(
      expect.objectContaining({ model: "gpt-5.3-codex" }),
    );
    expect(recordRun).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "codex-local:gpt-5.3-codex",
        provider: "codex_local",
        promptTokens: 0,
        completionTokens: 0,
        promptChars: "Score this lead.".length,
        usageSource: "unmetered",
        costSource: "unmetered",
        costUsd: 0,
      }),
    );
  });

  test("records Codex CLI token usage when the CLI reports it", async () => {
    const runCodexLocal = vi.fn(async () => ({
      content: "{\"ok\":true}",
      usage: { completionTokens: 24, promptTokens: 345 },
    }));
    const recordRun = vi.fn(async () => undefined);

    await callLlmWithUsage({
      model: "codex-default",
      job: "score",
      tier: "worker",
      provider: "codex_local",
      messages: [{ role: "user", content: "Score this lead." }],
      runCodexLocal,
      recordRun,
    });

    expect(recordRun).toHaveBeenCalledWith(expect.objectContaining({
      promptTokens: 345,
      completionTokens: 24,
      usageSource: "provider_reported",
      costSource: "unmetered",
      costUsd: 0,
    }));
  });

  test("records and blocks a prompt above the configured safety limit before calling a provider", async () => {
    vi.stubEnv("LLM_MAX_PROMPT_CHARS", "10");
    const fetcher = vi.fn();
    const recordRun = vi.fn(async () => undefined);

    try {
      await expect(callLlmWithUsage({
        apiKey: "test-key",
        model: "gpt-5.4-mini",
        job: "score",
        tier: "worker",
        provider: "openai",
        messages: [{ role: "user", content: "This prompt is too large." }],
        fetcher,
        recordRun,
        now: () => 1000,
        elapsedMs: () => 42,
      })).rejects.toThrow("above the 10-character safety limit");
    } finally {
      vi.unstubAllEnvs();
    }

    expect(fetcher).not.toHaveBeenCalled();
    expect(recordRun).toHaveBeenCalledWith(expect.objectContaining({
      provider: "openai",
      promptChars: "This prompt is too large.".length,
      usageSource: "unavailable",
      costSource: "unavailable",
      status: "failed",
    }));
  });

  test("uses the conservative prompt limit when configuration is absent or invalid", () => {
    expect(maxPromptChars({})).toBe(60_000);
    expect(maxPromptChars({ LLM_MAX_PROMPT_CHARS: "not-a-number" })).toBe(60_000);
  });
});
