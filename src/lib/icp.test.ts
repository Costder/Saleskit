import { describe, expect, test } from "vitest";
import { evaluateIcpEvaluation, parseIcpEvaluation } from "./icp";

const profile = {
  profileText: "Founder-led AI startup with a real product problem, a small team, and room for a hands-on builder to own important technical and product outcomes.",
  problemsText: "- Turn prototypes into reliable AI products\n- Build agent workflows with approvals",
  solutionsText: "- Build production workflows, integrations, monitoring, and recovery\n- Own product and technical delivery",
  proofText: "Shipped agent infrastructure and local operating tools.",
};

const sources = [
  { id: "L1" as const, label: "Lead record", body: "Founder-led company hiring an FDE for agent automation." },
  { id: "R1" as const, label: "Company research", body: "The company is building AI operations tools for teams." },
];

const validEvaluation = {
  fit_score: 88,
  recommendation: "pursue_now",
  summary: { text: "The role needs an owner for agent automation in a founder-led team.", source_ids: ["L1"] },
  matched_traits: [
    { text: "The company is hiring for agent automation ownership.", source_ids: ["L1"] },
    { text: "Its product is an AI operations tool.", source_ids: ["R1"] },
  ],
  problems_to_solve: [
    {
      problem: "The team needs reliable agent workflows that reduce founder operational load.",
      evidence: { text: "The role and product both center agent automation.", source_ids: ["L1", "R1"] },
      how_you_can_help: "Design the workflow, connect its systems, and add approvals, monitoring, and recovery from the start.",
    },
  ],
  offer: {
    positioning: "A hands-on builder who can turn an agent concept into an operating product.",
    offer: "A focused workflow and reliability plan for the highest-value operational bottleneck.",
    proof_to_use: "Show the shipped agent infrastructure and explain the approval and monitoring choices.",
    first_step: "Ask which founder workflow is still manual and map a small production-ready first release.",
  },
  questions_to_ask: [
    "Which operational workflow still depends directly on a founder today?",
    "What would make an agent workflow safe enough to trust in production?",
  ],
  risks: ["The hiring scope may be narrower than the ownership described in the listing."],
};

describe("ICP evaluation quality", () => {
  test("passes a cited evaluation with a complete offer", () => {
    const evaluation = parseIcpEvaluation(validEvaluation);
    const report = evaluateIcpEvaluation({ evaluation, profile, sources });

    expect(report).toMatchObject({ passed: true, score: 100 });
  });

  test("flags source references not supplied in the evaluation packet", () => {
    const evaluation = parseIcpEvaluation({
      ...validEvaluation,
      summary: { ...validEvaluation.summary, source_ids: ["R1"] },
    });
    const report = evaluateIcpEvaluation({ evaluation, profile, sources: [sources[0]] });

    expect(report.passed).toBe(false);
    expect(report.required_changes).toContain(
      "Cite only supplied lead or research evidence for every fit claim.",
    );
  });
});
