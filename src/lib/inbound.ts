import { z } from "zod";

const compactText = z.string().trim().min(1).max(500);
const evidenceRefSchema = z.union([
  z.literal("message"),
  z.string().trim().regex(/^S[1-9]\d*$/, "source IDs must use the S1 format"),
]);
const citedTextSchema = z.object({
  evidence: z.array(evidenceRefSchema).min(1).max(2),
  text: compactText,
});

export const inboundKindSchema = z.enum([
  "recruiter_intro",
  "referral",
  "interview_request",
  "offer",
  "client_inquiry",
  "other",
]);

export const inboundTriageSchema = z
  .object({
    call_questions: z.array(compactText).min(3).max(5),
    close_plan: z.array(compactText).min(2).max(3),
    facts: z.array(citedTextSchema).min(2).max(5),
    kind: inboundKindSchema,
    offer_checklist: z.array(compactText).max(5),
    reply_draft: z.object({
      body: z.string().trim().min(40).max(1_200),
      subject: z.string().trim().min(1).max(180).nullable(),
    }),
    risks: z.array(compactText).min(1).max(4),
    summary: citedTextSchema,
    urgency: z.enum(["reply_today", "reply_this_week", "no_deadline"]),
  })
  .superRefine((triage, context) => {
    if (triage.kind === "offer" && triage.offer_checklist.length < 3) {
      context.addIssue({
        code: "custom",
        message: "offers require at least three terms or questions to resolve",
        path: ["offer_checklist"],
      });
    }
  });

export type InboundTriage = z.infer<typeof inboundTriageSchema>;
export type InboundQualityCheck = {
  id:
    | "message"
    | "citation_integrity"
    | "evidence_coverage"
    | "reply_draft"
    | "call_questions"
    | "close_plan"
    | "risks"
    | "offer_terms";
  label: string;
  passed: boolean;
  points: number;
  reason: string;
};

export type InboundQualityReport = {
  checks: InboundQualityCheck[];
  passed: boolean;
  required_changes: string[];
  score: number;
};

function parsed(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    throw new Error("LLM response was not valid JSON");
  }
}

export function parseInboundTriage(value: unknown): InboundTriage {
  return inboundTriageSchema.parse(parsed(value));
}

function qualityCheck(check: InboundQualityCheck): InboundQualityCheck {
  return check;
}

function evidenceReferences(triage: InboundTriage): string[] {
  return [
    ...triage.summary.evidence,
    ...triage.facts.flatMap((fact) => fact.evidence),
  ];
}

export function evaluateInboundTriage({
  messageBody,
  sources,
  triage,
}: {
  messageBody: string;
  sources: readonly { url: string }[];
  triage: InboundTriage;
}): InboundQualityReport {
  const validEvidence = new Set([
    "message",
    ...sources.map((_, index) => `S${index + 1}`),
  ]);
  const references = evidenceReferences(triage);
  const checks: InboundQualityCheck[] = [
    qualityCheck({
      id: "message",
      label: "Incoming message captured",
      passed: messageBody.trim().length > 0,
      points: 15,
      reason: "The source message must be saved before an agent analyzes it.",
    }),
    qualityCheck({
      id: "citation_integrity",
      label: "Citation integrity",
      passed: references.length > 0 && references.every((reference) => validEvidence.has(reference)),
      points: 15,
      reason: "Every factual claim must cite the pasted message or a supplied research source.",
    }),
    qualityCheck({
      id: "evidence_coverage",
      label: "Evidence coverage",
      passed:
        triage.summary.evidence.length > 0 &&
        triage.facts.length >= 2 &&
        triage.facts.every((fact) => fact.evidence.length > 0),
      points: 20,
      reason: "The summary and at least two facts need concrete evidence references.",
    }),
    qualityCheck({
      id: "reply_draft",
      label: "Human-reviewed reply draft",
      passed: triage.reply_draft.body.trim().length >= 40,
      points: 15,
      reason: "A useful reply draft must be specific enough for human review.",
    }),
    qualityCheck({
      id: "call_questions",
      label: "Call questions",
      passed: triage.call_questions.length >= 3,
      points: 10,
      reason: "At least three questions are required before a call is prepared.",
    }),
    qualityCheck({
      id: "close_plan",
      label: "Close plan",
      passed: triage.close_plan.length >= 2,
      points: 10,
      reason: "The packet needs two concrete moves toward the next decision.",
    }),
    qualityCheck({
      id: "risks",
      label: "Risk coverage",
      passed: triage.risks.length >= 1,
      points: 5,
      reason: "At least one uncertainty or objection must be named.",
    }),
    qualityCheck({
      id: "offer_terms",
      label: "Offer checks",
      passed: triage.kind !== "offer" || triage.offer_checklist.length >= 3,
      points: 10,
      reason: triage.kind === "offer"
        ? "An offer needs at least three terms or questions to resolve before acceptance."
        : "This is not an offer, so no term checklist is required yet.",
    }),
  ];
  const score = checks
    .filter((check) => check.passed)
    .reduce((total, check) => total + check.points, 0);
  const critical = new Set<InboundQualityCheck["id"]>([
    "message",
    "citation_integrity",
    "evidence_coverage",
    "reply_draft",
  ]);

  return {
    checks,
    passed: score >= 80 && checks.filter((check) => critical.has(check.id)).every((check) => check.passed),
    required_changes: checks.filter((check) => !check.passed).map((check) => check.reason),
    score,
  };
}

function citationSuffix(references: readonly string[]): string {
  return ` [${references.join(", ")}]`;
}

export function formatInboundTriage({
  sources,
  triage,
}: {
  sources: readonly { url: string }[];
  triage: InboundTriage;
}): string {
  return [
    "## Inbound opportunity",
    `${triage.summary.text}${citationSuffix(triage.summary.evidence)}`,
    "",
    "## What is known",
    ...triage.facts.map((fact) => `- ${fact.text}${citationSuffix(fact.evidence)}`),
    "",
    "## Call questions",
    ...triage.call_questions.map((question) => `- ${question}`),
    "",
    "## Close plan",
    ...triage.close_plan.map((step) => `- ${step}`),
    ...(triage.kind === "offer"
      ? ["", "## Offer checks", ...triage.offer_checklist.map((item) => `- ${item}`)]
      : []),
    "",
    "## Risks",
    ...triage.risks.map((risk) => `- ${risk}`),
    "",
    "## Evidence",
    "- [message] Pasted incoming message",
    ...sources.map((source, index) => `- [S${index + 1}] ${source.url}`),
  ].join("\n");
}

export function formatInboundResponse(triage: InboundTriage): string {
  return [
    "## Suggested reply",
    ...(triage.reply_draft.subject ? [`Subject: ${triage.reply_draft.subject}`, ""] : []),
    triage.reply_draft.body,
  ].join("\n");
}

export function formatInboundQualityReport({
  fixInstructions,
  report,
  verdict,
}: {
  fixInstructions: string | null;
  report: InboundQualityReport;
  verdict: "pass" | "rework" | "reject" | "escalate";
}): string {
  return [
    "## Inbound quality check",
    `Deterministic score: ${report.score}/100 (${report.passed ? "pass" : "needs work"})`,
    `QA verdict: ${verdict}`,
    "",
    "## Checklist",
    ...report.checks.map((check) => `- ${check.passed ? "Pass" : "Needs work"}: ${check.label} (${check.points} points) - ${check.reason}`),
    ...(fixInstructions ? ["", "## QA instructions", fixInstructions] : []),
  ].join("\n");
}
