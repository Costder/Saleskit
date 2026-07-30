import { z } from "zod";

const compactText = z.string().trim().min(1).max(420);
const sourceIdSchema = z.enum(["L1", "R1"]);
const citedTextSchema = z.object({
  source_ids: z.array(sourceIdSchema).min(1).max(2),
  text: compactText,
});

export const icpRecommendationSchema = z.enum([
  "pursue_now",
  "research_more",
  "not_a_fit",
]);

export const icpEvaluationSchema = z
  .object({
    fit_score: z.number().int().min(0).max(100),
    recommendation: icpRecommendationSchema,
    summary: citedTextSchema,
    matched_traits: z.array(citedTextSchema).min(2).max(4),
    problems_to_solve: z
      .array(
        z.object({
          evidence: citedTextSchema,
          how_you_can_help: compactText,
          problem: compactText,
        }),
      )
      .min(1)
      .max(3),
    offer: z.object({
      first_step: compactText,
      offer: compactText,
      positioning: compactText,
      proof_to_use: compactText,
    }),
    questions_to_ask: z.array(compactText).min(2).max(4),
    risks: z.array(compactText).min(1).max(3),
  })
  .strict();

export type IcpEvaluation = z.infer<typeof icpEvaluationSchema>;
export type IcpRecommendation = z.infer<typeof icpRecommendationSchema>;

export type IcpProfileSnapshot = {
  name: string;
  problemsText: string;
  profileText: string;
  proofText: string;
  solutionsText: string;
};

export type IcpEvidenceSource = {
  body: string;
  id: "L1" | "R1";
  label: string;
};

export type IcpQualityReport = {
  checks: Array<{ earned: number; label: string; max: number; passed: boolean }>;
  passed: boolean;
  required_changes: string[];
  score: number;
};

export function parseIcpEvaluation(value: unknown): IcpEvaluation {
  if (typeof value === "string") {
    try {
      return icpEvaluationSchema.parse(JSON.parse(value));
    } catch (error) {
      if (error instanceof SyntaxError) throw new Error("ICP evaluator returned invalid JSON");
      throw error;
    }
  }

  return icpEvaluationSchema.parse(value);
}

function citationsAreValid(
  citations: readonly IcpEvidenceSource["id"][],
  sources: readonly IcpEvidenceSource[],
): boolean {
  const validIds = new Set(sources.map((source) => source.id));
  return citations.length > 0 && citations.every((sourceId) => validIds.has(sourceId));
}

function recommendationMatchesScore({
  fitScore,
  recommendation,
}: {
  fitScore: number;
  recommendation: IcpRecommendation;
}): boolean {
  if (recommendation === "pursue_now") return fitScore >= 70;
  if (recommendation === "not_a_fit") return fitScore <= 50;
  return fitScore >= 30 && fitScore <= 80;
}

export function evaluateIcpEvaluation({
  evaluation,
  sources,
  profile,
}: {
  evaluation: IcpEvaluation;
  profile: {
    problemsText: string;
    profileText: string;
    proofText: string;
    solutionsText: string;
  };
  sources: readonly IcpEvidenceSource[];
}): IcpQualityReport {
  const requiredChanges: string[] = [];
  const citedItems = [
    evaluation.summary,
    ...evaluation.matched_traits,
    ...evaluation.problems_to_solve.map((problem) => problem.evidence),
  ];
  const hasValidCitations = citedItems.every((item) =>
    citationsAreValid(item.source_ids, sources),
  );
  if (!hasValidCitations) {
    requiredChanges.push("Cite only supplied lead or research evidence for every fit claim.");
  }

  const scoreMatches = recommendationMatchesScore({
    fitScore: evaluation.fit_score,
    recommendation: evaluation.recommendation,
  });
  if (!scoreMatches) {
    requiredChanges.push("Make the recommendation agree with the 0 to 100 fit score.");
  }

  const hasProfile = profile.profileText.trim().length >= 120;
  if (!hasProfile) {
    requiredChanges.push("Save a fuller ideal customer profile before trusting this result.");
  }

  const hasOfferInputs =
    profile.problemsText.trim().length > 0 && profile.solutionsText.trim().length > 0;
  if (!hasOfferInputs) {
    requiredChanges.push("Add the problems you solve and how you solve them before using the offer guidance.");
  }

  const hasSpecificProblems = evaluation.problems_to_solve.every(
    (problem) =>
      problem.problem.trim().length >= 20 && problem.how_you_can_help.trim().length >= 20,
  );
  if (!hasSpecificProblems) {
    requiredChanges.push("Make each problem and how you can help specific to this lead.");
  }

  const hasOffer = Object.values(evaluation.offer).every((value) => value.trim().length >= 20);
  if (!hasOffer) {
    requiredChanges.push("Complete the positioning, offer, proof, and first step.");
  }

  const hasQuestions = evaluation.questions_to_ask.length >= 2;
  if (!hasQuestions) requiredChanges.push("Provide at least two questions for the conversation.");

  const checks = [
    { label: "Evidence citations", max: 25, earned: hasValidCitations ? 25 : 0, passed: hasValidCitations },
    { label: "Fit decision", max: 15, earned: scoreMatches ? 15 : 0, passed: scoreMatches },
    { label: "Saved ideal customer", max: 10, earned: hasProfile ? 10 : 0, passed: hasProfile },
    { label: "Your problem and solution", max: 15, earned: hasOfferInputs ? 15 : 0, passed: hasOfferInputs },
    { label: "Specific problems", max: 15, earned: hasSpecificProblems ? 15 : 0, passed: hasSpecificProblems },
    { label: "Positioning and offer", max: 10, earned: hasOffer ? 10 : 0, passed: hasOffer },
    { label: "Conversation questions", max: 10, earned: hasQuestions ? 10 : 0, passed: hasQuestions },
  ];
  const score = checks.reduce((total, check) => total + check.earned, 0);

  return {
    checks,
    passed: score >= 80 && hasValidCitations && scoreMatches && hasOfferInputs && hasOffer,
    required_changes: requiredChanges,
    score,
  };
}

function citationLabel(sourceIds: readonly string[]): string {
  return sourceIds.map((sourceId) => `[${sourceId}]`).join(" ");
}

export function formatIcpEvaluation({
  evaluation,
  sources,
}: {
  evaluation: IcpEvaluation;
  sources: readonly IcpEvidenceSource[];
}): string {
  return [
    `## Ideal customer fit: ${evaluation.fit_score}/100`,
    `Recommendation: ${evaluation.recommendation.replaceAll("_", " ")}`,
    "",
    "## Why this fits",
    `${evaluation.summary.text} ${citationLabel(evaluation.summary.source_ids)}`,
    ...evaluation.matched_traits.map((item) => `- ${item.text} ${citationLabel(item.source_ids)}`),
    "",
    "## Problems you can solve",
    ...evaluation.problems_to_solve.flatMap((problem) => [
      `- ${problem.problem} ${citationLabel(problem.evidence.source_ids)}`,
      `  How you can help: ${problem.how_you_can_help}`,
    ]),
    "",
    "## Positioning and offer",
    `Positioning: ${evaluation.offer.positioning}`,
    `Offer: ${evaluation.offer.offer}`,
    `Proof to use: ${evaluation.offer.proof_to_use}`,
    `First step: ${evaluation.offer.first_step}`,
    "",
    "## Questions to ask",
    ...evaluation.questions_to_ask.map((question) => `- ${question}`),
    "",
    "## Risks",
    ...evaluation.risks.map((risk) => `- ${risk}`),
    "",
    "## Evidence",
    ...sources.map((source) => `- [${source.id}] ${source.label}: ${source.body}`),
  ].join("\n");
}

export function formatIcpQualityReport({
  report,
  verdict,
  fixInstructions,
}: {
  fixInstructions: string | null;
  report: IcpQualityReport;
  verdict: "escalate" | "pass" | "reject" | "rework";
}): string {
  return [
    `## ICP evaluation quality: ${report.score}/100`,
    `Manager verdict: ${verdict}`,
    ...report.checks.map(
      (check) => `- ${check.label}: ${check.earned}/${check.max}${check.passed ? "" : " - needs work"}`,
    ),
    ...(report.required_changes.length
      ? ["", "## Required changes", ...report.required_changes.map((change) => `- ${change}`)]
      : []),
    ...(fixInstructions ? ["", "## Manager instructions", fixInstructions] : []),
  ].join("\n");
}
