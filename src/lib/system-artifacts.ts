import { z } from "zod";

const goldenFixtureResultSchema = z.object({
  agent: z.string().trim().min(1),
  fixtureId: z.string().trim().min(1),
  passed: z.boolean(),
  reason: z.string().trim().min(1),
});

export const goldenEvalArtifactSchema = z.object({
  managerVerdict: z.enum(["pass", "rework", "reject", "escalate"]),
  passRate: z.number().min(0).max(1),
  passed: z.number().int().nonnegative(),
  results: z.array(goldenFixtureResultSchema).min(1),
  total: z.number().int().positive(),
}).superRefine((artifact, context) => {
  if (artifact.passed > artifact.total || artifact.total !== artifact.results.length) {
    context.addIssue({ code: "custom", message: "golden artifact counts must match results" });
  }
});

export type GoldenEvalArtifact = z.infer<typeof goldenEvalArtifactSchema>;

export function parseGoldenEvalArtifact(value: unknown): GoldenEvalArtifact {
  return goldenEvalArtifactSchema.parse(value);
}

export const directorRecommendationSchema = z.object({
  title: z.string().min(1),
  rationale: z.string().min(1),
  action: z.string().min(1),
  approvalRequired: z.literal(true),
});

export const directorRecommendationDecisionSchema = z.enum(["approved", "dismissed"]);
export type DirectorRecommendationDecision = z.infer<
  typeof directorRecommendationDecisionSchema
>;

export function directorRecommendationKey(index: number): string {
  return `recommendation-${index}`;
}

export const directorReportSchema = z.object({
  decisions: z.record(z.string(), directorRecommendationDecisionSchema).default({}),
  summary: z.string().min(1),
  working: z.array(z.string().min(1)),
  leaking: z.array(z.string().min(1)),
  recommendations: z.array(directorRecommendationSchema).max(3),
});

export type DirectorReport = z.infer<typeof directorReportSchema>;

export function parseDirectorReport(value: unknown): DirectorReport {
  return directorReportSchema.parse(value);
}

export function parseDirectorReportContent(content: string): DirectorReport {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error("Director report was not valid JSON");
  }
  return parseDirectorReport(parsed);
}

export function directorArtifactRef(periodStart: Date, periodEnd: Date): string {
  return `director-report:${periodStart.toISOString().slice(0, 10)}:${periodEnd
    .toISOString()
    .slice(0, 10)}`;
}
