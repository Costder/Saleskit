import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, test } from "vitest";

describe("prompt contracts", () => {
  test("gives score QA the same deterministic policy as the scorer", async () => {
    const rubric = await readFile(
      resolve(process.cwd(), "prompts/rubrics/score.md"),
      "utf8",
    );

    expect(rubric).toContain("Start at `0`");
    expect(rubric).toContain("`+3` for agents, agentic work, or multi-agent systems");
    expect(rubric).toContain("`-3` for 7+ years experience, PhD-only, or staff-plus requirements");
    expect(rubric).toContain("total equals `score`");
    expect(rubric).toContain("`score >= 7` and at least three of the four qualification signals are true");
  });
});
