import { z } from "zod";

const qualificationSignalSchema = z
  .object({
    value: z.boolean(),
    note: z.string().trim().min(1),
  })
  .strict();

const extractedLeadFieldsSchema = z
  .object({
    company: z.string().trim().min(1),
    domain: z.string().trim().min(1).optional(),
    contact_name: z.string().trim().min(1).optional(),
    contact_email: z.string().trim().email().optional(),
    comp_note: z.string().trim().min(1).optional(),
  })
  .strict();

export const scorerOutputSchema = z
  .object({
    score: z.number().int().min(0).max(10),
    rationale: z
      .string()
      .trim()
      .min(1)
      .max(400)
      .refine(
        (rationale) => /(?:\+|-)[1-3](?:\b|\s)/.test(rationale),
        "rationale must show at least one rubric score adjustment",
      ),
    qualification: z
      .object({
        pain: qualificationSignalSchema,
        buyer: qualificationSignalSchema,
        fit: qualificationSignalSchema,
        timing: qualificationSignalSchema,
      })
      .strict(),
    role_track: z.enum(["swe", "fde", "sales_eng", "other"]),
    extracted: extractedLeadFieldsSchema,
  })
  .strict();

export type ScorerOutput = z.infer<typeof scorerOutputSchema>;

export function parseScorerOutput(output: unknown): ScorerOutput {
  return scorerOutputSchema.parse(output);
}
