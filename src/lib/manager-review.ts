import { z } from "zod";

const rubricScoreSchema = z
  .object({
    pass: z.boolean(),
    reason: z.string().trim().min(1).max(400),
  })
  .strict();

export const managerReviewSchema = z
  .object({
    verdict: z.enum(["pass", "rework", "reject", "escalate"]),
    rubric_scores: z.record(z.string().trim().min(1), rubricScoreSchema).refine(
      (scores) => Object.keys(scores).length > 0,
      "review must include at least one rubric score",
    ),
    fix_instructions: z.string().trim().min(1).max(1_000).nullable(),
  })
  .strict()
  .superRefine((review, context) => {
    if (review.verdict === "rework" && !review.fix_instructions) {
      context.addIssue({
        code: "custom",
        message: "rework verdict requires fix instructions",
        path: ["fix_instructions"],
      });
    }
  });

export type ManagerReview = z.infer<typeof managerReviewSchema>;

export function parseManagerReview(output: unknown): ManagerReview {
  return managerReviewSchema.parse(output);
}
