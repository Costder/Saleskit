import { describe, expect, test } from "vitest";
import {
  evaluateGoldenFixture,
  executeGoldenEvalFixtures,
  goldenEvalFixtures,
  goldenEvalModelInput,
  normalizeGoldenEvalArtifact,
  runGoldenEvalFixtures,
  validateGoldenEvalFixtures,
} from "./golden-evals";

const scoreOutput = {
  score: 8,
  rationale: "+3 strong fit and +2 urgent timing",
  qualification: {
    pain: { value: true, note: "clear pain" },
    buyer: { value: true, note: "buyer is known" },
    fit: { value: true, note: "role fits" },
    timing: { value: true, note: "active hiring" },
  },
  role_track: "fde",
  extracted: { company: "Seed startup" },
};

describe("golden eval fixtures", () => {
  test("ships 15 to 20 structured fixtures across worker agents", () => {
    const summary = validateGoldenEvalFixtures(goldenEvalFixtures);
    expect(summary.total).toBeGreaterThanOrEqual(15);
    expect(summary.total).toBeLessThanOrEqual(20);
    expect(summary.agents).toEqual(["brief-builder", "drafter", "parser", "scorer", "watchout-note"]);
    expect(summary.idsAreUnique).toBe(true);
    expect(typeof goldenEvalFixtures[0]?.input).toBe("object");
  });

  test("does not pass a fixture when no current worker output was executed", async () => {
    const result = await runGoldenEvalFixtures(goldenEvalFixtures);
    expect(result.passed).toBe(0);
    expect(result.results[0]?.reason).toBe("worker output was not executed");
  });

  test("adapts parser alert and reply fixtures through production helpers", async () => {
    const linkedin = goldenEvalFixtures.find((fixture) => fixture.id === "parser-linkedin-alert-1")!;
    const reply = goldenEvalFixtures.find((fixture) => fixture.id === "parser-reply-1")!;
    await expect(normalizeGoldenEvalArtifact(linkedin, null)).resolves.toMatchObject({ company: "OpenAI", roleTitle: "Forward Deployed Engineer" });
    await expect(normalizeGoldenEvalArtifact(reply, null)).resolves.toMatchObject({ eventType: "reply_detected" });
  });

  test("adapts scorer output through parsing and qualification state transition", async () => {
    const fixture = goldenEvalFixtures.find((item) => item.id === "score-agent-infra-1")!;
    const artifact = await normalizeGoldenEvalArtifact(fixture, scoreOutput);
    expect(artifact).toMatchObject({ role_track: "fde", score: 8, stage: "qualified", locationType: "remote" });
    await expect(evaluateGoldenFixture(fixture, scoreOutput)).resolves.toMatchObject({ passed: true });
  });

  test("adapts drafter output through buildDraft validation", async () => {
    const fixture = goldenEvalFixtures.find((item) => item.id === "draft-breakup-1")!;
    await expect(normalizeGoldenEvalArtifact(fixture, { subject: "Closing the loop", body: "No pressure if the timing is off. Happy to close the loop." })).resolves.toMatchObject({ status: "ready", sequenceStep: 4, channel: "email" });
    await expect(normalizeGoldenEvalArtifact(fixture, { subject: "Bad", body: "just following up" })).rejects.toThrow("banned phrase");
  });

  test("adapts brief and watchout artifacts through production validators", async () => {
    const brief = goldenEvalFixtures.find((item) => item.id === "brief-builder-sourced-1")!;
    const watchout = goldenEvalFixtures.find((item) => item.id === "watchout-note-no-duplicate-1")!;
    const briefOutput = (brief.input.kind === "brief" ? brief.input.packet : null)!;
    expect(await normalizeGoldenEvalArtifact(brief, briefOutput)).toEqual(briefOutput);
    await expect(normalizeGoldenEvalArtifact(watchout, { body: "- Verify compensation\n- Confirm scope" })).resolves.toMatchObject({ kind: "ai_watchout", body: "- Verify compensation\n- Confirm scope" });
  });

  test("serializes model inputs using production payload envelopes", () => {
    const scorer = goldenEvalFixtures.find((fixture) => fixture.agent === "scorer")!;
    const drafter = goldenEvalFixtures.find((fixture) => fixture.agent === "drafter")!;
    expect(goldenEvalModelInput(scorer)).toHaveProperty("lead");
    expect(goldenEvalModelInput(scorer)).toHaveProperty("feedback");
    expect(goldenEvalModelInput(drafter)).toHaveProperty("input");
  });

  test("executes every fixture through an injected worker and evaluates normalized output", async () => {
    const fixture = goldenEvalFixtures.find((item) => item.id === "score-agent-infra-1")!;
    const result = await executeGoldenEvalFixtures([fixture], async () => ({ output: scoreOutput }));
    expect(result.executed).toBe(1);
    expect(result.passed).toBe(1);
    expect(result.errors).toEqual([]);
  });

  test("keeps an injected worker failure from becoming a pass", async () => {
    const result = await executeGoldenEvalFixtures([goldenEvalFixtures[0]!], async () => ({ error: "OPENROUTER_API_KEY is required for LLM jobs" }));
    expect(result.passed).toBe(0);
    expect(result.results[0]).toEqual(expect.objectContaining({ passed: false }));
    expect(result.errors).toEqual(["score-agent-infra-1: OPENROUTER_API_KEY is required for LLM jobs"]);
  });
});
