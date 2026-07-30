import { describe, expect, test } from "vitest";
import { formatOpportunityResearch, parseOpportunityResearch } from "./opportunity-research";

const validResearch = {
  company_snapshot: {
    summary: "Acme builds evaluation tools for AI teams.",
    source_ids: ["S1"],
  },
  opportunity: {
    summary: "The FDE role needs customer-facing technical proof.",
    source_ids: ["S2"],
  },
  company_insights: [
    {
      insight: "The company sells evaluation tooling to AI teams.",
      why_it_matters: "the candidate can lead with production eval and agent evidence.",
      source_ids: ["S1"],
    },
    {
      insight: "The role is customer-facing and technical.",
      why_it_matters: "A proof-driven discovery approach fits the interview need.",
      source_ids: ["S2"],
    },
  ],
  interviewer_insights: [
    {
      insight: "No direct interviewer evidence was supplied.",
      why_it_matters: "Ask who owns the decision and what success looks like.",
      source_ids: [],
    },
  ],
  call_questions: [
    "Which customer problem makes this role urgent now?",
    "What would a strong first 30 days prove?",
    "Who will evaluate the technical and customer-facing parts of the role?",
  ],
  close_strategy: ["Lead with deployed agent systems.", "Use an evaluation case study."],
  first_move: "Send a concise note tied to the role's customer proof requirement.",
  risks: ["No hiring manager contact is available."],
};

describe("opportunity research artifacts", () => {
  test("accepts compact sourced company and opportunity research", () => {
    const research = parseOpportunityResearch(validResearch);

    expect(formatOpportunityResearch({ research, sources: ["https://acme.example"] })).toContain(
      "## Questions for the call",
    );
  });

});
