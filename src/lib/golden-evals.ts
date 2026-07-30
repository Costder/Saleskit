import { buildDraft, type DraftInput } from "./drafter";
import { parseJobAlertEmail, type JobAlertEmailInput } from "./gmail-parser";
import { detectReplyTarget, type GmailMessageEnvelope, type KnownReplyTarget } from "./gmail-scanner";
import { validateBriefArtifact, type BriefArtifactInput } from "./brief-artifact";
import { createAiWatchoutNote, type ExistingLeadNote } from "./note-assistant";
import { parseScorerOutput, type ScorerOutput } from "./scorer";
import { transitionLead } from "./pipeline";
import type { LeadPipelineState, Qualification } from "./types";

export type GoldenEvalAgent =
  | "brief-builder"
  | "drafter"
  | "parser"
  | "scorer"
  | "watchout-note";

type GoldenScoreLead = {
  id: string;
  company: string;
  companyDomain: string | null;
  contactName: string | null;
  contactRole: string | null;
  contactEmail: string | null;
  contactXHandle: string | null;
  contactLinkedinUrl: string | null;
  roleTitle: string;
  roleTrack: "swe" | "fde" | "sales_eng" | "other";
  locationType: "remote" | "phoenix" | "hybrid" | "other";
  source: string;
  sourceRef: string;
  sourceUrl: string;
  stage: LeadPipelineState["stage"];
  score: number | null;
  qualification: Qualification | null;
  sequenceStep: number;
  reviveCount: number;
  nextTouchDate: Date | null;
  reviveAt: Date | null;
  compNote: string | null;
};

export type GoldenParserInput =
  | { kind: "job-alert"; email: JobAlertEmailInput }
  | { kind: "reply"; message: GmailMessageEnvelope; targets: readonly KnownReplyTarget[] }
  | { kind: "noise"; email: JobAlertEmailInput };

export type GoldenEvalInput =
  | GoldenParserInput
  | { kind: "score-lead"; lead: GoldenScoreLead; feedback?: string }
  | { kind: "draft"; input: DraftInput; feedback?: string }
  | { kind: "brief"; packet: { bodyMd: string; sources: string[] } }
  | {
      kind: "watchout";
      body: string;
      existingNotes: readonly ExistingLeadNote[];
      leadId: string;
    };

export type GoldenEvalFixture = {
  agent: GoldenEvalAgent;
  expected: Record<string, unknown>;
  id: string;
  input: GoldenEvalInput;
};

export type GoldenEvalFixtureResult = {
  agent: GoldenEvalAgent;
  fixtureId: string;
  passed: boolean;
  reason: string;
};

export type GoldenEvalExecution = { output?: unknown; error?: string };
export type GoldenEvalRunner = (fixture: GoldenEvalFixture) => Promise<GoldenEvalExecution>;

function objectOutput(output: unknown): Record<string, unknown> | null {
  return typeof output === "object" && output !== null && !Array.isArray(output)
    ? output as Record<string, unknown>
    : null;
}

function locationType(location: string): "remote" | "phoenix" | "hybrid" | "other" {
  const value = location.toLowerCase();
  if (value.includes("remote")) return "remote";
  if (value.includes("phoenix")) return "phoenix";
  if (value.includes("hybrid")) return "hybrid";
  return "other";
}

function scorePipelineState(lead: GoldenScoreLead, scored: ScorerOutput): LeadPipelineState {
  return {
    id: lead.id,
    stage: lead.stage,
    score: scored.score,
    qualification: scored.qualification,
    sequenceStep: lead.sequenceStep,
    reviveCount: lead.reviveCount,
    nextTouchDate: lead.nextTouchDate?.toISOString().slice(0, 10) ?? null,
    reviveAt: lead.reviveAt?.toISOString().slice(0, 10) ?? null,
  };
}

function parseWatchoutBody(output: unknown): { body: string } | { skip: true } {
  if (typeof output === "string") return { body: output };
  const record = objectOutput(output);
  if (record?.skip === true) return { skip: true };
  if (typeof record?.body === "string") return { body: record.body };
  throw new Error("watchout note response must include body or skip");
}

export function goldenEvalModelInput(fixture: GoldenEvalFixture): unknown {
  const input = fixture.input;
  switch (input.kind) {
    case "score-lead": return { lead: input.lead, feedback: input.feedback };
    case "draft": return { input: input.input, feedback: input.feedback };
    case "brief": return input.packet;
    case "watchout": return { brief: input, existingNotes: input.existingNotes, lead: { id: input.leadId } };
    default: return input;
  }
}

export async function normalizeGoldenEvalArtifact(
  fixture: GoldenEvalFixture,
  workerOutput: unknown,
): Promise<Record<string, unknown>> {
  const input = fixture.input;
  if (fixture.agent === "parser") {
    if (input.kind === "reply") {
      const target = detectReplyTarget(input.message, input.targets);
      return target ? { eventType: "reply_detected", reason: target.reason } : { ignored: true };
    }
    if (input.kind !== "job-alert" && input.kind !== "noise") {
      throw new Error("parser fixture input is not a Gmail input");
    }
    try {
      const parsed = parseJobAlertEmail(input.email);
      return {
        ...parsed,
        source: "email_alert",
        locationType: locationType(parsed.location),
      };
    } catch {
      return { ignored: true };
    }
  }

  if (fixture.agent === "scorer") {
    if (input.kind !== "score-lead") throw new Error("scorer fixture input is not a score lead");
    const scored = parseScorerOutput(workerOutput);
    const transition = transitionLead(scorePipelineState(input.lead, scored), {
      type: "score_completed",
      at: "2026-01-01T00:00:00.000Z",
    });
    return {
      ...scored,
      stage: transition.lead.stage,
      company: input.lead.company,
      roleTitle: input.lead.roleTitle,
      locationType: input.lead.locationType,
      source: input.lead.source,
    };
  }

  if (fixture.agent === "drafter") {
    if (input.kind !== "draft") throw new Error("drafter fixture input is not a draft input");
    const draft = await buildDraft({ input: input.input, callDraftModel: async () => workerOutput });
    return draft as unknown as Record<string, unknown>;
  }

  if (fixture.agent === "brief-builder") {
    if (input.kind !== "brief") throw new Error("brief fixture input is not a brief artifact");
    const artifact = validateBriefArtifact(workerOutput as BriefArtifactInput);
    return artifact as unknown as Record<string, unknown>;
  }

  if (input.kind !== "watchout") throw new Error("watchout fixture input is not a watchout input");
  const model = parseWatchoutBody(workerOutput);
  if ("skip" in model) return { duplicate: true };
  const note = createAiWatchoutNote({ body: model.body, existingNotes: input.existingNotes, leadId: input.leadId });
  return note ? note as unknown as Record<string, unknown> : { duplicate: true };
}

function valueAt(output: Record<string, unknown>, keys: readonly string[]): unknown {
  for (const key of keys) if (output[key] !== undefined) return output[key];
  const extracted = objectOutput(output.extracted);
  for (const key of keys) if (extracted?.[key] !== undefined) return extracted[key];
  return undefined;
}

function textOutput(output: Record<string, unknown>): string {
  return [output.subject, output.body, output.bodyMd, output.body_md]
    .filter((value): value is string => typeof value === "string").join("\n");
}

function wordCount(value: string): number { return value.trim().split(/\s+/).filter(Boolean).length; }
function sentenceCount(value: string): number { return value.split(/[.!?]+/).filter((part) => part.trim()).length; }
function questionCount(value: string): number {
  const section = value.match(/^## Questions\s*\n([\s\S]*?)(?=\n## |$)/im)?.[1] ?? "";
  return section.split("\n").filter((line) => /^\s*-\s+/.test(line)).length;
}

function equalsExpected(actual: unknown, expected: unknown): boolean {
  return typeof actual === "string" && typeof expected === "string"
    ? actual.trim().toLowerCase() === expected.trim().toLowerCase() : actual === expected;
}

export async function evaluateGoldenFixture(fixture: GoldenEvalFixture, workerOutput?: unknown): Promise<GoldenEvalFixtureResult> {
  if (workerOutput === undefined) return { agent: fixture.agent, fixtureId: fixture.id, passed: false, reason: "worker output was not executed" };
  let output: Record<string, unknown>;
  try { output = await normalizeGoldenEvalArtifact(fixture, workerOutput); }
  catch (error) {
    return { agent: fixture.agent, fixtureId: fixture.id, passed: false, reason: error instanceof Error ? error.message : "artifact normalization failed" };
  }

  const expected = fixture.expected;
  const text = textOutput(output);
  const checks: Array<{ label: string; passed: boolean }> = [];
  const score = valueAt(output, ["score"]);
  if (typeof expected.minScore === "number") checks.push({ label: "minScore", passed: typeof score === "number" && score >= expected.minScore });
  if (typeof expected.maxScore === "number") checks.push({ label: "maxScore", passed: typeof score === "number" && score <= expected.maxScore });
  const exactKeys = [["roleTrack", ["role_track"]], ["locationType", ["locationType"]], ["stage", ["stage"]], ["company", ["company"]], ["roleTitle", ["roleTitle"]], ["source", ["source"]], ["eventType", ["eventType"]], ["noteKind", ["kind"]]] as const;
  for (const [label, keys] of exactKeys) if (expected[label] !== undefined) checks.push({ label, passed: equalsExpected(valueAt(output, keys), expected[label]) });
  if (expected.needsResearch !== undefined) checks.push({ label: "needsResearch", passed: equalsExpected(valueAt(output, ["needs_research"]), expected.needsResearch) });
  if (expected.channel !== undefined) checks.push({ label: "channel", passed: equalsExpected(output.channel, expected.channel === "manual_social_comment" ? "x_comment" : expected.channel) });
  if (expected.ignored !== undefined) checks.push({ label: "ignored", passed: equalsExpected(output.ignored, expected.ignored) });
  if (expected.bannedPhrases === false) checks.push({ label: "bannedPhrases", passed: !/just following up|hope this finds you well/i.test(text) });
  if (expected.subjectCase === "sentence") checks.push({ label: "subjectCase", passed: typeof output.subject === "string" && output.subject[0] === output.subject[0]?.toUpperCase() });
  if (typeof expected.maxWords === "number") checks.push({ label: "maxWords", passed: wordCount(text) <= expected.maxWords });
  if (typeof expected.maxSentences === "number") checks.push({ label: "maxSentences", passed: sentenceCount(text) <= expected.maxSentences });
  if (expected.lowPressure === true) checks.push({ label: "lowPressure", passed: /no pressure|no worries|all good|close the loop/i.test(text) });
  if (typeof expected.sections === "number") checks.push({ label: "sections", passed: (text.match(/^## /gm) ?? []).length === expected.sections });
  if (typeof expected.questions === "number") checks.push({ label: "questions", passed: questionCount(text) === expected.questions });
  if (expected.sourceMarkers === true) checks.push({ label: "sourceMarkers", passed: /\[\d+\]/.test(text) });
  if (typeof expected.maxBullets === "number") checks.push({ label: "maxBullets", passed: text.split("\n").filter((line) => /^\s*-\s+/.test(line)).length <= expected.maxBullets });
  if (expected.duplicate === false) checks.push({ label: "duplicate", passed: output.duplicate !== true });
  const failed = checks.filter((check) => !check.passed).map((check) => check.label);
  return { agent: fixture.agent, fixtureId: fixture.id, passed: failed.length === 0 && checks.length === Object.keys(expected).length, reason: failed.length ? `failed labels: ${failed.join(", ")}` : `${checks.length} declared labels satisfied` };
}

export async function runGoldenEvalFixtures(fixtures: readonly GoldenEvalFixture[] = goldenEvalFixtures, workerOutputs: Readonly<Record<string, unknown>> = {}) {
  const results = await Promise.all(fixtures.map((fixture) => evaluateGoldenFixture(fixture, workerOutputs[fixture.id])));
  const passed = results.filter((result) => result.passed).length;
  return { passed, passRate: results.length ? passed / results.length : 0, results, total: results.length };
}

export async function executeGoldenEvalFixtures(fixtures: readonly GoldenEvalFixture[] = goldenEvalFixtures, execute: GoldenEvalRunner) {
  const results: GoldenEvalFixtureResult[] = [], errors: string[] = [];
  for (const fixture of fixtures) {
    const execution = await execute(fixture);
    if (execution.error) errors.push(`${fixture.id}: ${execution.error}`);
    const result = await evaluateGoldenFixture(fixture, execution.output);
    results.push({ ...result, reason: execution.error ? `${result.reason}; ${execution.error}` : result.reason });
  }
  const passed = results.filter((result) => result.passed).length;
  return { passed, passRate: results.length ? passed / results.length : 0, results, total: results.length, executed: results.length, errors };
}

const scoreLead = (id: string, company: string, roleTitle: string, locationType: GoldenScoreLead["locationType"], stage: LeadPipelineState["stage"] = "prospect"): GoldenScoreLead => ({
  id, company, companyDomain: `https://${company.toLowerCase().replace(/\s+/g, "")}.com`, contactName: "Alex", contactRole: "Founder", contactEmail: "alex@example.com", contactXHandle: null, contactLinkedinUrl: null,
  roleTitle, roleTrack: "other", locationType, source: "email_alert", sourceRef: id, sourceUrl: "https://example.com/job", stage, score: null, qualification: null,
  sequenceStep: 0, reviveCount: 0, nextTouchDate: null, reviveAt: null, compNote: null,
});
const draftInput = (step: 1 | 2 | 3 | 4, company = "Acme AI"): DraftInput => ({
  lead: { id: `draft-${step}`, company, companyDomain: "https://acme.example", contactName: "Alex", contactRole: "Founder", contactEmail: "alex@example.com", roleTitle: "Founding Engineer", source: "email_alert", sourceRef: "draft", sourceUrl: "https://example.com/job" },
  priorTouches: [], sequenceStep: step,
});
const validBrief = { bodyMd: "## Company Snapshot\nAcme [1].\n## The Person\nAlex.\n## Likely Pain\nVisibility.\n## Questions\n- One?\n- Two?\n- Three?\n## I Built The Thing You Need\nProof.\n## Comp And Context Flags\nUnknown.", sources: ["https://example.com"] };

export const goldenEvalFixtures: GoldenEvalFixture[] = [
  { id: "score-agent-infra-1", agent: "scorer", input: { kind: "score-lead", lead: scoreLead("score-1", "Seed startup", "Forward Deployed Engineer", "remote") }, expected: { minScore: 8, roleTrack: "fde" } },
  { id: "score-generic-crud-1", agent: "scorer", input: { kind: "score-lead", lead: scoreLead("score-2", "Enterprise Co", "CRUD Engineer", "other") }, expected: { maxScore: 4, stage: "nurture" } },
  { id: "score-sales-eng-1", agent: "scorer", input: { kind: "score-lead", lead: scoreLead("score-3", "AI Infra", "Solutions Engineer", "remote") }, expected: { minScore: 7, roleTrack: "sales_eng" } },
  { id: "score-phoenix-1", agent: "scorer", input: { kind: "score-lead", lead: scoreLead("score-4", "Phoenix Co", "Founding Engineer", "phoenix") }, expected: { minScore: 7, locationType: "phoenix" } },
  { id: "score-phd-filter-1", agent: "scorer", input: { kind: "score-lead", lead: scoreLead("score-5", "Research Lab", "Research Scientist", "other") }, expected: { maxScore: 3 } },
  { id: "draft-teardown-needs-research-1", agent: "drafter", input: { kind: "draft", input: draftInput(1, "Stealth startup") }, expected: { needsResearch: true } },
  { id: "draft-step1-specific-1", agent: "drafter", input: { kind: "draft", input: draftInput(1) }, expected: { subjectCase: "sentence", bannedPhrases: false } },
  { id: "draft-step2-surround-1", agent: "drafter", input: { kind: "draft", input: draftInput(2) }, expected: { channel: "manual_social_comment" } },
  { id: "draft-step3-short-1", agent: "drafter", input: { kind: "draft", input: draftInput(3) }, expected: { maxWords: 80 } },
  { id: "draft-breakup-1", agent: "drafter", input: { kind: "draft", input: draftInput(4) }, expected: { maxSentences: 2, lowPressure: true } },
  { id: "parser-linkedin-alert-1", agent: "parser", input: { kind: "job-alert", email: { from: "jobs@linkedin.com", subject: "Jobs", body: "OpenAI is hiring a Forward Deployed Engineer\nLocation: Remote\nhttps://example.com/job", messageId: "linkedin-1" } }, expected: { company: "OpenAI", roleTitle: "Forward Deployed Engineer" } },
  { id: "parser-indeed-alert-1", agent: "parser", input: { kind: "job-alert", email: { from: "alert@indeed.com", subject: "Jobs", body: "AI Sales Engineer\nMercor\nPhoenix, AZ\nhttps://example.com/job", messageId: "indeed-1" } }, expected: { company: "Mercor", locationType: "phoenix" } },
  { id: "parser-wellfound-alert-1", agent: "parser", input: { kind: "job-alert", email: { from: "jobs@wellfound.com", subject: "Jobs", body: "Founding Engineer\nAcme AI\nRemote\nhttps://example.com/job", messageId: "wellfound-1" } }, expected: { source: "email_alert", locationType: "remote" } },
  { id: "parser-reply-1", agent: "parser", input: { kind: "reply", message: { id: "reply-1", from: "Alex <alex@example.com>", subject: "Re: the candidate intro", threadId: "thread-1" }, targets: [{ leadId: "lead-1", contactEmail: "alex@example.com", subject: "the candidate intro", threadId: "thread-1" }] }, expected: { eventType: "reply_detected" } },
  { id: "parser-noise-1", agent: "parser", input: { kind: "noise", email: { from: "newsletter@example.com", subject: "Noise", body: "Unrelated", messageId: "noise-1" } }, expected: { ignored: true } },
  { id: "brief-builder-sourced-1", agent: "brief-builder", input: { kind: "brief", packet: validBrief }, expected: { sections: 6, questions: 3, sourceMarkers: true } },
  { id: "watchout-note-no-duplicate-1", agent: "watchout-note", input: { kind: "watchout", body: "- Confirm compensation\n- Verify product scope", existingNotes: [], leadId: "lead-watchout" }, expected: { noteKind: "ai_watchout", maxBullets: 3, duplicate: false } },
];

export function validateGoldenEvalFixtures(fixtures: readonly GoldenEvalFixture[]): { agents: GoldenEvalAgent[]; idsAreUnique: boolean; total: number } {
  return { agents: [...new Set(fixtures.map((fixture) => fixture.agent))].sort(), idsAreUnique: new Set(fixtures.map((fixture) => fixture.id)).size === fixtures.length, total: fixtures.length };
}
