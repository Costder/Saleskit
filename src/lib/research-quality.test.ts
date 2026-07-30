import { describe, expect, test } from "vitest";
import { parseOpportunityResearch } from "./opportunity-research";
import { evaluateOpportunityResearch, formatResearchQualityReport } from "./research-quality";

const sources = [
  { kind: "website" as const, url: "https://acme.example", snippet: "Acme builds evaluation tools for AI teams." },
  { kind: "hn_mention" as const, url: "https://news.ycombinator.com/item?id=1", snippet: "Acme is hiring a forward deployed engineer." },
];

function validResearch(overrides: Record<string, unknown> = {}) {
  return parseOpportunityResearch({
    company_snapshot: { summary: "Acme builds evaluation tools for AI teams.", source_ids: ["S1"] },
    opportunity: { summary: "The FDE role is customer-facing and technical.", source_ids: ["S2"] },
    company_insights: [
      { insight: "Acme sells evaluation tooling.", why_it_matters: "the candidate can show production eval work.", source_ids: ["S1"] },
      { insight: "The role is forward deployed.", why_it_matters: "Customer-facing proof is central to the interview.", source_ids: ["S2"] },
    ],
    interviewer_insights: [
      { insight: "No direct interviewer evidence was supplied.", why_it_matters: "Ask who owns the decision.", source_ids: [] },
    ],
    call_questions: [
      "Which customer problem is most urgent?",
      "What would a strong first 30 days prove?",
      "Who evaluates technical and customer-facing work?",
    ],
    close_strategy: ["Lead with a production proof.", "Tie the proof to the urgent customer problem."],
    first_move: "Send a concise role-specific note.",
    risks: ["The hiring manager is not identified."],
    ...overrides,
  });
}

describe("research quality gate", () => {
  test("passes a fully cited research packet with call questions and a close plan", () => {
    const report = evaluateOpportunityResearch({ research: validResearch(), sources });

    expect(report.passed).toBe(true);
    expect(report.score).toBe(100);
    expect(formatResearchQualityReport({ report, verdict: "pass", fixInstructions: null })).toContain(
      "Deterministic score: 100/100",
    );
  });

  test("fails a packet whose citations do not exist in the source packet", () => {
    const research = validResearch({
      company_snapshot: { summary: "Acme builds evaluation tools for AI teams.", source_ids: ["S9"] },
    });
    const report = evaluateOpportunityResearch({ research, sources });

    expect(report.passed).toBe(false);
    expect(report.checks.find((check) => check.id === "citation_integrity")?.passed).toBe(false);
  });
});
