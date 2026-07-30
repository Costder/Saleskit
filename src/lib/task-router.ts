import type { LeadStage } from "./types";

export type RouterTaskType =
  | "aftercare"
  | "brief"
  | "draft"
  | "golden_eval"
  | "icp_evaluate"
  | "inbound_triage"
  | "parse_email"
  | "research"
  | "score"
  | "watchout_note"
  | "weekly_review";

export type RouterTaskStatus =
  | "approved"
  | "assigned"
  | "escalated"
  | "failed"
  | "human_flagged"
  | "in_review"
  | "produced"
  | "queued"
  | "resolved"
  | "rework";

export type RouterTier = "director" | "manager" | "worker";

export type RouterLead = {
  hasRelationshipPlan?: boolean;
  id: string;
  hasCompanyResearch?: boolean;
  stage: LeadStage;
  score: number | null;
  nextTouchDate: string | null;
  sequenceStep: number;
  reviveAt: string | null;
  hasBrief: boolean;
  hasAiWatchoutNote: boolean;
};

export type RouterTask = {
  leadId: string | null;
  type: RouterTaskType;
  status: RouterTaskStatus;
};

export type TaskMandate = {
  objective: string;
  inputRefs: string[];
  outputSchemaId: string;
  rubricId: string;
  tokenBudget: number;
};

export type NewRouterTask = {
  leadId: string;
  type: RouterTaskType;
  status: "queued";
  assignedTier: RouterTier;
  priority: number;
  mandate: TaskMandate;
};

const activeStatuses = new Set<RouterTaskStatus>([
  "assigned",
  "in_review",
  "produced",
  "queued",
  "rework",
]);

export function taskStatusIsActive(status: RouterTaskStatus): boolean {
  return activeStatuses.has(status);
}

const MAX_TASKS_PER_RUN = 25;
const MAX_ACTIVE_TASKS_PER_LEAD = 3;

function activeTasksForLead(tasks: readonly RouterTask[], leadId: string): number {
  return tasks.filter(
    (task) => task.leadId === leadId && taskStatusIsActive(task.status),
  ).length;
}

function hasActiveTask({
  leadId,
  tasks,
  type,
}: {
  leadId: string;
  tasks: readonly RouterTask[];
  type: RouterTaskType;
}): boolean {
  return tasks.some(
    (task) =>
      task.leadId === leadId &&
      task.type === type &&
      taskStatusIsActive(task.status),
  );
}

function scoreTask(lead: RouterLead): NewRouterTask {
  return {
    leadId: lead.id,
    type: "score",
    status: "queued",
    assignedTier: "worker",
    priority: 70,
    mandate: {
      objective: "Score lead fit for the candidate's job-search pipeline",
      inputRefs: [lead.id],
      outputSchemaId: "scorer.v1",
      rubricId: "score.rubric.v1",
      tokenBudget: 900,
    },
  };
}

function researchTask(lead: RouterLead): NewRouterTask {
  return {
    leadId: lead.id,
    type: "research",
    status: "queued",
    assignedTier: "worker",
    priority: 75,
    mandate: {
      objective: "Research the company and opportunity before qualification",
      inputRefs: [lead.id],
      outputSchemaId: "opportunity-research.v1",
      rubricId: "opportunity-research.rubric.v1",
      tokenBudget: 650,
    },
  };
}

function draftTask(lead: RouterLead): NewRouterTask {
  return {
    leadId: lead.id,
    type: "draft",
    status: "queued",
    assignedTier: "worker",
    priority: 90,
    mandate: {
      objective: `Draft sequence step ${lead.sequenceStep + 1} for human review`,
      inputRefs: [lead.id],
      outputSchemaId: "drafter.v1",
      rubricId: "draft.rubric.v1",
      tokenBudget: 1200,
    },
  };
}

function briefTask(lead: RouterLead): NewRouterTask {
  return {
    leadId: lead.id,
    type: "brief",
    status: "queued",
    assignedTier: "worker",
    priority: 80,
    mandate: {
      objective: "Build a one-page call brief for the candidate",
      inputRefs: [lead.id],
      outputSchemaId: "brief.v1",
      rubricId: "brief.rubric.v1",
      tokenBudget: 2000,
    },
  };
}

function watchoutNoteTask(lead: RouterLead): NewRouterTask {
  return {
    leadId: lead.id,
    type: "watchout_note",
    status: "queued",
    assignedTier: "worker",
    priority: 60,
    mandate: {
      objective: "Write one ai_watchout note from the current brief",
      inputRefs: [lead.id],
      outputSchemaId: "watchout-note.v1",
      rubricId: "watchout-note.rubric.v1",
      tokenBudget: 500,
    },
  };
}

function aftercareTask(lead: RouterLead): NewRouterTask {
  return {
    leadId: lead.id,
    type: "aftercare",
    status: "queued",
    assignedTier: "worker",
    priority: 85,
    mandate: {
      objective: "Create a post-close relationship and first-90-day success plan",
      inputRefs: [lead.id],
      outputSchemaId: "aftercare.v1",
      rubricId: "aftercare.rubric.v1",
      tokenBudget: 650,
    },
  };
}

function candidatesForLead({
  lead,
  monthlyBudgetExceeded,
  today,
}: {
  lead: RouterLead;
  monthlyBudgetExceeded: boolean;
  today: string;
}): NewRouterTask[] {
  const candidates: NewRouterTask[] = [];

  if (lead.stage === "prospect" && lead.score === null && !lead.hasCompanyResearch) {
    candidates.push(researchTask(lead));
  }

  if (lead.stage === "prospect" && lead.score === null && lead.hasCompanyResearch) {
    candidates.push(scoreTask(lead));
  }

  if (
    lead.stage === "qualified" ||
    (lead.stage === "in_sequence" &&
      lead.sequenceStep < 4 &&
      lead.nextTouchDate !== null &&
      lead.nextTouchDate <= today)
  ) {
    candidates.push(draftTask(lead));
  }

  if (
    !monthlyBudgetExceeded &&
    (lead.stage === "replied" || lead.stage === "meeting_booked") &&
    !lead.hasBrief
  ) {
    candidates.push(briefTask(lead));
  }

  if (
    !monthlyBudgetExceeded &&
    (lead.stage === "replied" || lead.stage === "meeting_booked") &&
    lead.hasBrief &&
    !lead.hasAiWatchoutNote
  ) {
    candidates.push(watchoutNoteTask(lead));
  }

  if (lead.stage === "closed_won" && !lead.hasRelationshipPlan) {
    candidates.push(aftercareTask(lead));
  }

  return candidates;
}

export function routeTasks({
  allowedTypes,
  existingTasks,
  leads,
  monthlyBudgetExceeded,
  today,
}: {
  allowedTypes?: readonly RouterTaskType[];
  existingTasks: readonly RouterTask[];
  leads: readonly RouterLead[];
  monthlyBudgetExceeded: boolean;
  today: string;
}): NewRouterTask[] {
  const routed: NewRouterTask[] = [];
  const activeTasks = [...existingTasks];

  for (const lead of leads) {
    for (const candidate of candidatesForLead({
      lead,
      monthlyBudgetExceeded,
      today,
    })) {
      if (allowedTypes && !allowedTypes.includes(candidate.type)) {
        continue;
      }

      if (routed.length >= MAX_TASKS_PER_RUN) {
        return routed;
      }

      if (activeTasksForLead(activeTasks, lead.id) >= MAX_ACTIVE_TASKS_PER_LEAD) {
        continue;
      }

      if (
        hasActiveTask({
          leadId: lead.id,
          tasks: activeTasks,
          type: candidate.type,
        })
      ) {
        continue;
      }

      routed.push(candidate);
      activeTasks.push(candidate);
    }
  }

  return routed.sort((a, b) => b.priority - a.priority).slice(0, MAX_TASKS_PER_RUN);
}
