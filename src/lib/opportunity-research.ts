import { z } from "zod";

const compactText = z.string().trim().min(1).max(420);
const sourceIdSchema = z.string().trim().regex(/^S[1-9]\d*$/, "source IDs must use the S1 format");
const citedSummarySchema = z.object({
  source_ids: z.array(sourceIdSchema).min(1).max(2),
  summary: compactText,
});
const citedInsightSchema = z.object({
  insight: compactText,
  source_ids: z.array(sourceIdSchema).min(1).max(2),
  why_it_matters: compactText,
});
const interviewerInsightSchema = z.object({
  insight: compactText,
  source_ids: z.array(sourceIdSchema).max(2),
  why_it_matters: compactText,
});

export const opportunityResearchSchema = z
  .object({
    call_questions: z.array(compactText).min(3).max(5),
    close_strategy: z.array(compactText).min(2).max(3),
    company_insights: z.array(citedInsightSchema).min(2).max(4),
    company_snapshot: citedSummarySchema,
    first_move: compactText,
    interviewer_insights: z.array(interviewerInsightSchema).min(1).max(3),
    opportunity: citedSummarySchema,
    risks: z.array(compactText).min(1).max(4),
  })
  .superRefine((research, context) => {
    for (const [index, insight] of research.interviewer_insights.entries()) {
      if (
        insight.source_ids.length === 0 &&
        !/\b(no direct|unknown|not supplied|not available|not identified)\b/i.test(insight.insight)
      ) {
        context.addIssue({
          code: "custom",
          message: "uncited interviewer insights must explicitly disclose missing direct evidence",
          path: ["interviewer_insights", index, "insight"],
        });
      }
    }
  });

export type OpportunityResearch = z.infer<typeof opportunityResearchSchema>;

function parsed(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    throw new Error("LLM response was not valid JSON");
  }
}

export function parseOpportunityResearch(value: unknown): OpportunityResearch {
  return opportunityResearchSchema.parse(parsed(value));
}

export function formatOpportunityResearch({
  research,
  sources,
}: {
  research: OpportunityResearch;
  sources: readonly string[];
}): string {
  const citations = (sourceIds: readonly string[]) => ` [${sourceIds.join(", ")}]`;
  const insightLines = (items: OpportunityResearch["company_insights"]) =>
    items.flatMap((item) => [
      `- ${item.insight}${citations(item.source_ids)}`,
      `  Why it matters: ${item.why_it_matters}`,
    ]);
  const interviewerLines = research.interviewer_insights.flatMap((item) => [
    `- ${item.insight}${item.source_ids.length ? citations(item.source_ids) : ""}`,
    `  Why it matters: ${item.why_it_matters}`,
  ]);

  return [
    "## Company and opportunity research",
    `${research.company_snapshot.summary}${citations(research.company_snapshot.source_ids)}`,
    "",
    "## Opportunity",
    `${research.opportunity.summary}${citations(research.opportunity.source_ids)}`,
    "",
    "## Company insights",
    ...insightLines(research.company_insights),
    "",
    "## Likely interviewers",
    ...interviewerLines,
    "",
    "## Questions for the call",
    ...research.call_questions.map((question) => `- ${question}`),
    "",
    "## Close strategy",
    ...research.close_strategy.map((item) => `- ${item}`),
    "",
    "## First move",
    research.first_move,
    "",
    "## Risks",
    ...research.risks.map((item) => `- ${item}`),
    "",
    "## Sources",
    ...sources.map((source, index) => `- [S${index + 1}] ${source}`),
  ].join("\n");
}
