import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { CodexLocalRun, LlmMessage } from "./llm";

const LOCAL_CODEX_TIMEOUT_MS = 120_000;

export function resolveCodexCommand({
  args,
  executable,
  bundledCliPath,
  platform = process.platform,
  comspec = process.env.ComSpec,
}: {
  args: string[];
  executable: string;
  bundledCliPath?: string;
  platform?: NodeJS.Platform;
  comspec?: string;
}): { args: string[]; command: string } {
  if (platform === "win32" && executable === "codex" && bundledCliPath) {
    return {
      command: process.execPath,
      args: [bundledCliPath, ...args],
    };
  }

  if (platform === "win32") {
    return {
      command: comspec || "cmd.exe",
      args: ["/d", "/s", "/c", executable, ...args],
    };
  }

  return { command: executable, args };
}

function bundledCodexCliPath(): string | undefined {
  if (process.platform !== "win32" || !process.env.APPDATA) return undefined;

  const cliPath = join(
    process.env.APPDATA,
    "npm",
    "node_modules",
    "@openai",
    "codex",
    "bin",
    "codex.js",
  );

  return existsSync(cliPath) ? cliPath : undefined;
}

function localPrompt(messages: LlmMessage[], maxOutputTokens: number | undefined): string {
  return [
    "Return only the final response. Do not modify files, run shell commands, or access the network.",
    maxOutputTokens ? `Keep the response within ${maxOutputTokens} tokens.` : "",
    ...messages.map((message) => `## ${message.role}\n${message.content}`),
  ].filter(Boolean).join("\n\n");
}

export function extractFinalCodexMessage(stdout: string): string {
  const messages: string[] = [];

  for (const line of stdout.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const event = JSON.parse(line) as {
        item?: { text?: unknown; type?: unknown };
        type?: unknown;
      };
      if (event.type === "item.completed" && event.item?.type === "agent_message" && typeof event.item.text === "string") {
        messages.push(event.item.text);
      }
    } catch {
      // Codex emits JSONL in this mode; ignore a malformed diagnostic line.
    }
  }

  const content = messages.at(-1)?.trim();
  if (!content) throw new Error("Local Codex did not return a final message");
  return content;
}

export function extractCodexError(stdout: string): string | undefined {
  let message: string | undefined;

  for (const line of stdout.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const event = JSON.parse(line) as {
        error?: { message?: unknown };
        message?: unknown;
        type?: unknown;
      };
      if (event.type === "error" && typeof event.message === "string") {
        message = event.message;
      }
      if (event.type === "turn.failed" && typeof event.error?.message === "string") {
        message = event.error.message;
      }
    } catch {
      // Codex emits JSONL in this mode; ignore a malformed diagnostic line.
    }
  }

  return message;
}

export function extractCodexUsage(stdout: string): CodexLocalRun["usage"] {
  let usage: CodexLocalRun["usage"];

  for (const line of stdout.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const event = JSON.parse(line) as {
        type?: unknown;
        usage?: {
          input_tokens?: unknown;
          output_tokens?: unknown;
          reasoning_output_tokens?: unknown;
        };
      };
      if (event.type !== "turn.completed" || !event.usage) continue;

      const inputTokens = event.usage.input_tokens;
      const outputTokens = event.usage.output_tokens;
      const reasoningTokens = event.usage.reasoning_output_tokens;
      if (typeof inputTokens !== "number" || typeof outputTokens !== "number") continue;

      usage = {
        promptTokens: Math.max(0, Math.floor(inputTokens)),
        completionTokens: Math.max(
          0,
          Math.floor(outputTokens) +
            (typeof reasoningTokens === "number" ? Math.max(0, Math.floor(reasoningTokens)) : 0),
        ),
      };
    } catch {
      // Codex emits JSONL in this mode; ignore a malformed diagnostic line.
    }
  }

  return usage;
}

export async function runLocalCodex({
  maxOutputTokens,
  messages,
  model,
}: {
  maxOutputTokens?: number;
  messages: LlmMessage[];
  model: string;
}): Promise<CodexLocalRun> {
  if (process.env.CODEX_LOCAL_ENABLED !== "true") {
    throw new Error("Set CODEX_LOCAL_ENABLED=true before selecting the local Codex provider");
  }

  const stdout = await new Promise<string>((resolveRun, rejectRun) => {
    const codexArgs = [
        "exec",
        "--ephemeral",
        "--json",
        "--ignore-user-config",
        "--ignore-rules",
        "--sandbox",
        "read-only",
        "--skip-git-repo-check",
        ...(model === "codex-default" ? [] : ["--model", model]),
        localPrompt(messages, maxOutputTokens),
      ];
    const command = resolveCodexCommand({
      args: codexArgs,
      bundledCliPath: bundledCodexCliPath(),
      executable: process.env.CODEX_LOCAL_EXECUTABLE || "codex",
    });
    const child = spawn(command.command, command.args, {
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const output: Buffer[] = [];
    const errors: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => output.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => errors.push(chunk));
    const timeout = setTimeout(() => {
      child.kill();
      rejectRun(new Error("Local Codex timed out"));
    }, Math.min(LOCAL_CODEX_TIMEOUT_MS, Math.max(15_000, (maxOutputTokens ?? 1_000) * 100)));
    child.once("error", (error) => {
      clearTimeout(timeout);
      rejectRun(error);
    });
    child.once("exit", (code) => {
      clearTimeout(timeout);
      if (code === 0) {
        resolveRun(Buffer.concat(output).toString("utf8"));
      } else {
        const outputText = Buffer.concat(output).toString("utf8");
        const detail = extractCodexError(outputText) ?? Buffer.concat(errors).toString("utf8").trim();
        rejectRun(new Error(`Local Codex exited with code ${code ?? "unknown"}${detail ? `: ${detail.slice(0, 300)}` : ""}`));
      }
    });
  });

  return {
    content: extractFinalCodexMessage(stdout),
    usage: extractCodexUsage(stdout),
  };
}
