import { z } from "zod";
import { phoenixDate } from "./daily-digest";

const compactText = z.string().trim().min(1).max(420);

export const aftercareDayOffsets = [0, 7, 30, 60, 90] as const;
export const recurringRelationshipIntervalDays = 90;

const aftercareDayOffsetSchema = z.union([
  z.literal(0),
  z.literal(7),
  z.literal(30),
  z.literal(60),
  z.literal(90),
]);

const aftercareMilestoneSchema = z
  .object({
    day_offset: aftercareDayOffsetSchema,
    evidence_to_record: compactText,
    next_action: compactText,
    success_criteria: compactText,
    title: compactText,
  })
  .strict();

export const aftercarePlanSchema = z
  .object({
    relationship_goal: compactText,
    milestones: z.array(aftercareMilestoneSchema).length(aftercareDayOffsets.length),
    risks: z.array(compactText).min(1).max(4),
  })
  .strict()
  .superRefine((plan, context) => {
    const offsets = plan.milestones.map((milestone) => milestone.day_offset).sort((a, b) => a - b);

    if (offsets.some((offset, index) => offset !== aftercareDayOffsets[index])) {
      context.addIssue({
        code: "custom",
        message: "milestones must cover days 0, 7, 30, 60, and 90 exactly once",
        path: ["milestones"],
      });
    }
  });

export type AftercarePlan = z.infer<typeof aftercarePlanSchema>;

export type AftercareQualityReport = {
  checks: {
    evidence: boolean;
    lifecycle: boolean;
    specificity: boolean;
    successCriteria: boolean;
  };
  passed: boolean;
  requiredChanges: string[];
  score: number;
};

export type RelationshipAttention = "blocked" | "completed" | "due_today" | "overdue" | "upcoming";

export function parseAftercarePlan(value: unknown): AftercarePlan {
  const parsed = typeof value === "string" ? JSON.parse(value) : value;
  return aftercarePlanSchema.parse(parsed);
}

export function evaluateAftercarePlan(plan: AftercarePlan): AftercareQualityReport {
  const lifecycle = plan.milestones.map((milestone) => milestone.day_offset).sort((a, b) => a - b)
    .every((offset, index) => offset === aftercareDayOffsets[index]);
  const evidence = plan.milestones.every((milestone) => milestone.evidence_to_record.length >= 12);
  const successCriteria = plan.milestones.every((milestone) => milestone.success_criteria.length >= 12);
  const specificity = plan.relationship_goal.length >= 12 && plan.milestones.every(
    (milestone) => milestone.next_action.length >= 12 && milestone.title.length >= 6,
  );
  const checks = { evidence, lifecycle, specificity, successCriteria };
  const score = Object.values(checks).filter(Boolean).length * 25;
  const requiredChanges: string[] = [];

  if (!lifecycle) requiredChanges.push("Include exactly one milestone for days 0, 7, 30, 60, and 90.");
  if (!evidence) requiredChanges.push("Tell the user what proof to record for every milestone.");
  if (!successCriteria) requiredChanges.push("Define a concrete success criterion for every milestone.");
  if (!specificity) requiredChanges.push("Use specific relationship goals, titles, and next actions.");

  return {
    checks,
    passed: score === 100,
    requiredChanges,
    score,
  };
}

function addDays(date: string, days: number): string {
  const value = new Date(`${date}T12:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function relationshipDueDate({
  acceptedAt,
  dayOffset,
}: {
  acceptedAt: Date;
  dayOffset: (typeof aftercareDayOffsets)[number];
}): string {
  return addDays(phoenixDate(acceptedAt), dayOffset);
}

export function isRecurringRelationshipMilestone(dayOffset: number): boolean {
  return dayOffset >= recurringRelationshipIntervalDays
    && dayOffset % recurringRelationshipIntervalDays === 0;
}

export function nextRecurringRelationshipDueDate(completedAt: Date): string {
  return addDays(phoenixDate(completedAt), recurringRelationshipIntervalDays);
}

export function relationshipAttention({
  dueDate,
  status,
  today,
}: {
  dueDate: string;
  status: "blocked" | "completed" | "open" | "skipped";
  today: string;
}): RelationshipAttention {
  if (status === "completed" || status === "skipped") return "completed";
  if (status === "blocked") return "blocked";
  if (dueDate < today) return "overdue";
  if (dueDate === today) return "due_today";
  return "upcoming";
}

export function formatAftercarePlan(plan: AftercarePlan): string {
  return [
    "## Relationship plan",
    plan.relationship_goal,
    "",
    "## Milestones",
    ...plan.milestones
      .sort((left, right) => left.day_offset - right.day_offset)
      .flatMap((milestone) => [
        `### Day ${milestone.day_offset}: ${milestone.title}`,
        `Action: ${milestone.next_action}`,
        `Done looks like: ${milestone.success_criteria}`,
        `Record: ${milestone.evidence_to_record}`,
        "",
      ]),
    "## Risks to watch",
    ...plan.risks.map((risk) => `- ${risk}`),
  ].join("\n");
}

export function formatAftercareQualityReport({
  report,
  verdict,
  fixInstructions,
}: {
  fixInstructions: string | null;
  report: AftercareQualityReport;
  verdict: "escalate" | "pass" | "reject" | "rework";
}): string {
  return [
    "## Relationship plan quality check",
    `Deterministic score: ${report.score}/100`,
    `Manager verdict: ${verdict}`,
    `Lifecycle: ${report.checks.lifecycle ? "pass" : "fix"}`,
    `Success criteria: ${report.checks.successCriteria ? "pass" : "fix"}`,
    `Evidence to record: ${report.checks.evidence ? "pass" : "fix"}`,
    `Specific next actions: ${report.checks.specificity ? "pass" : "fix"}`,
    ...(report.requiredChanges.length ? ["", "Required changes", ...report.requiredChanges.map((item) => `- ${item}`)] : []),
    ...(fixInstructions ? ["", `Manager notes: ${fixInstructions}`] : []),
  ].join("\n");
}
