import { z } from "zod";

const draftReadySchema = z
  .object({
    subject: z.string().trim().min(1).max(160),
    body: z.string().trim().min(1).max(2_000),
  })
  .strict();

const draftNeedsResearchSchema = z
  .object({
    needs_research: z.literal(true),
    risk_notes: z.string().trim().min(1).max(1_000),
  })
  .strict();

const draftModelResultSchema = z.union([draftReadySchema, draftNeedsResearchSchema]);

type DraftChannel = "email" | "linkedin" | "x_comment";

export type DraftLeadInput = {
  id: string;
  company: string;
  companyDomain: string | null;
  contactName: string | null;
  contactRole: string | null;
  contactEmail: string | null;
  roleTitle: string;
  source: string;
  sourceRef: string;
  sourceUrl: string;
};

export type DraftInput = {
  lead: DraftLeadInput;
  priorTouches: Array<{
    bodyFinal: string;
    channel: string;
    sentAt: Date;
    subject: string | null;
  }>;
  sequenceStep: 1 | 2 | 3 | 4;
};

export type BuiltDraft =
  | {
      body: string;
      channel: DraftChannel;
      sequenceStep: 1 | 2 | 3 | 4;
      status: "ready";
      subject: string;
    }
  | {
      riskNotes: string;
      status: "needs_research";
    };

function wordCount(value: string): number {
  return value.trim().split(/\s+/).filter(Boolean).length;
}

function sentenceCount(value: string): number {
  return value.split(/[.!?]+/).filter((sentence) => sentence.trim()).length;
}

function channelForStep(step: DraftInput["sequenceStep"]): DraftChannel {
  return step === 2 ? "x_comment" : "email";
}

function validateDraftForStep({
  body,
  sequenceStep,
  subject,
}: {
  body: string;
  sequenceStep: DraftInput["sequenceStep"];
  subject: string;
}): void {
  if (/\u2014/.test(body) || /\u2014/.test(subject)) {
    throw new Error("draft must not use em dashes");
  }

  if (/\bjust following up\b|\bi hope this finds you well\b/i.test(body)) {
    throw new Error("draft contains a banned phrase");
  }

  const words = wordCount(body);

  if (sequenceStep === 1 && (words < 75 || words > 125)) {
    throw new Error("step 1 draft must be 75 to 125 words");
  }

  if (sequenceStep === 3 && words > 80) {
    throw new Error("step 3 draft must be 80 words or fewer");
  }

  if (sequenceStep === 4 && sentenceCount(body) > 2) {
    throw new Error("step 4 draft must be two sentences or fewer");
  }
}

export async function buildDraft({
  callDraftModel,
  input,
}: {
  callDraftModel: (input: DraftInput) => Promise<unknown>;
  input: DraftInput;
}): Promise<BuiltDraft> {
  const result = draftModelResultSchema.parse(await callDraftModel(input));

  if ("needs_research" in result) {
    return {
      status: "needs_research",
      riskNotes: result.risk_notes,
    };
  }

  validateDraftForStep({
    body: result.body,
    sequenceStep: input.sequenceStep,
    subject: result.subject,
  });

  return {
    status: "ready",
    channel: channelForStep(input.sequenceStep),
    sequenceStep: input.sequenceStep,
    subject: result.subject,
    body: result.body,
  };
}
