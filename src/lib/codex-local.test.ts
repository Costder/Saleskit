import { describe, expect, test } from "vitest";
import {
  extractCodexUsage,
  extractCodexError,
  extractFinalCodexMessage,
  resolveCodexCommand,
} from "./codex-local";

describe("local Codex runner", () => {
  test("extracts the last assistant message from Codex JSONL", () => {
    const output = [
      JSON.stringify({ type: "thread.started" }),
      JSON.stringify({ type: "item.completed", item: { type: "agent_message", text: "first" } }),
      JSON.stringify({ type: "item.completed", item: { type: "agent_message", text: "final" } }),
    ].join("\n");

    expect(extractFinalCodexMessage(output)).toBe("final");
  });

  test("rejects local runs that do not yield an assistant message", () => {
    expect(() => extractFinalCodexMessage(JSON.stringify({ type: "thread.completed" }))).toThrow(
      "Local Codex did not return a final message",
    );
  });

  test("extracts Codex usage from a completed turn", () => {
    const output = JSON.stringify({
      type: "turn.completed",
      usage: {
        input_tokens: 123,
        output_tokens: 45,
        reasoning_output_tokens: 6,
      },
    });

    expect(extractCodexUsage(output)).toEqual({
      promptTokens: 123,
      completionTokens: 51,
    });
  });

  test("extracts a failed-turn message from Codex JSONL", () => {
    const output = [
      JSON.stringify({ type: "error", message: "usage limit reached" }),
      JSON.stringify({ type: "turn.failed", error: { message: "retry at 4:31 AM" } }),
    ].join("\n");

    expect(extractCodexError(output)).toBe("retry at 4:31 AM");
  });

  test("uses cmd.exe to launch the Windows Codex shim without enabling a shell", () => {
    expect(resolveCodexCommand({
      args: ["exec", "--json"],
      executable: "codex",
      platform: "win32",
      comspec: "C:\\Windows\\System32\\cmd.exe",
    })).toEqual({
      command: "C:\\Windows\\System32\\cmd.exe",
      args: ["/d", "/s", "/c", "codex", "exec", "--json"],
    });
  });

  test("runs the known global Codex JavaScript entrypoint directly on Windows", () => {
    expect(resolveCodexCommand({
      args: ["exec", "--json"],
      executable: "codex",
      bundledCliPath: "C:\\Users\\candidate\\AppData\\Roaming\\npm\\node_modules\\@openai\\codex\\bin\\codex.js",
      platform: "win32",
    })).toEqual({
      command: process.execPath,
      args: [
        "C:\\Users\\candidate\\AppData\\Roaming\\npm\\node_modules\\@openai\\codex\\bin\\codex.js",
        "exec",
        "--json",
      ],
    });
  });
});
