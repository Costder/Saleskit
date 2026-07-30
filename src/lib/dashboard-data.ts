import { getDb } from "@/db/client";
import { agentRuns, events, jobRuns, leads, reviews, systemArtifacts, tasks } from "@/db/schema";
import { monthlyBudgetLimitUsd } from "./budget";
import { KNOWN_JOBS } from "./jobs";
import type { ActivityItem, AgentProfile, StatMetric } from "./mock-data";
import { buildUsageAnalysis, type CostSource, type UsageAnalysis, type UsageSource } from "./usage-analysis";
import {
  directorRecommendationKey,
  directorReportSchema,
  goldenEvalArtifactSchema,
  type DirectorRecommendationDecision,
} from "./system-artifacts";

type RunStatus = "failed" | "running" | "success";
type JobHealthStatus = RunStatus | "not_run" | "paused" | "recovered";
type TaskStatus =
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
type TaskType =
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
type Tier = "director" | "manager" | "worker";
type LeadStage =
  | "closed_lost"
  | "closed_won"
  | "discovery_done"
  | "in_sequence"
  | "meeting_booked"
  | "negotiating"
  | "nurture"
  | "prospect"
  | "qualified"
  | "replied";
type ReviewVerdict = "escalate" | "pass" | "reject" | "rework";
type EventType =
  | "call_booked"
  | "note_added"
  | "reply_detected"
  | "relationship_milestone_updated"
  | "resume_click"
  | "stage_change";

export type DashboardLeadRow = {
  appliedViaPortal: boolean;
  company: string;
  createdAt: Date;
  id: string;
  roleTitle: string;
  sequenceStep: number;
  stage: LeadStage;
};

export type DashboardTaskRow = {
  assignedTier: Tier;
  createdAt: Date;
  id: string;
  leadId: string | null;
  outputRef: string | null;
  status: TaskStatus;
  type: TaskType;
};

export type DashboardReviewRow = {
  createdAt: Date;
  taskId: string;
  verdict: ReviewVerdict;
};

export type DashboardAgentRunRow = {
  completionTokens?: number;
  costSource?: CostSource;
  costUsd: number | string;
  createdAt: Date;
  job: string;
  latencyMs?: number;
  maxOutputTokens?: number;
  model?: string;
  promptChars?: number;
  promptTokens?: number;
  provider?: string;
  status: RunStatus;
  tier: Tier;
  usageSource?: UsageSource;
};

export type DashboardJobRunRow = {
  error: string | null;
  finishedAt: Date | null;
  itemsProcessed: number;
  job: string;
  startedAt: Date;
  status: RunStatus;
};

export type DashboardEventRow = {
  id: string;
  leadId: string;
  occurredAt: Date;
  type: EventType;
};

export type OpsTaskSummary = {
  age: string;
  lead: string;
  reviewAudit: string;
  status: TaskStatus;
  task: TaskType;
  tier: Tier;
};

export type JobHealthSummary = {
  job: string;
  lastRun: string;
  status: JobHealthStatus;
};

export type EscalationSummary = {
  body: string;
  title: string;
};

export type DirectorRecommendationSummary = EscalationSummary & {
  artifactId?: string;
  decision?: DirectorRecommendationDecision;
  recommendationKey?: string;
};

export type BudgetSummary = {
  caption: string;
  current: number;
  label: string;
  limit: number;
  tone: "accent" | "warning";
};

export type GoldenEvalTrendPoint = {
  date: string;
  passRate: number;
};

export type OpsDashboardSnapshot = {
  activity: ActivityItem[];
  agents: AgentProfile[];
  budget: BudgetSummary;
  escalations: EscalationSummary[];
  jobHealth: JobHealthSummary[];
  taskRows: OpsTaskSummary[];
  unavailableReason?: string;
};

export type StatsDashboardSnapshot = {
  costPerBookedCall: {
    body: string;
    value: string;
  };
  directorReport: {
    recommendations: DirectorRecommendationSummary[];
    summary: string;
  };
  goldenEval: {
    breakdown: string[];
    label: string;
    passRate: string;
    trend: GoldenEvalTrendPoint[];
  };
  spend: BudgetSummary & {
    breakdown: string[];
  };
  stats: StatMetric[];
  usage: UsageAnalysis;
  unavailableReason?: string;
};

export type DashboardArtifactRow = {
  id?: string;
  kind: "director_report" | "golden_eval";
  payload: unknown;
  periodEnd: Date;
  periodStart: Date;
  taskId?: string | null;
};

type OpsRows = {
  agentRuns: DashboardAgentRunRow[];
  events: DashboardEventRow[];
  jobRuns: DashboardJobRunRow[];
  leads: DashboardLeadRow[];
  reviews: DashboardReviewRow[];
  tasks: DashboardTaskRow[];
  artifacts?: DashboardArtifactRow[];
};

type StatsRows = OpsRows;

function unavailableMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Database unavailable";
}

function numeric(value: number | string): number {
  const parsed = typeof value === "number" ? value : Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function monthStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

function recentWindowStart(now: Date): Date {
  return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
}

function rowsSince<T extends { createdAt: Date }>(
  rows: readonly T[],
  start: Date,
): T[] {
  return rows.filter((row) => row.createdAt >= start);
}

function formatAge(now: Date, date: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 60_000));

  if (minutes < 1) {
    return "now";
  }

  if (minutes < 60) {
    return `${minutes}m`;
  }

  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours}h`;
  }

  return `${Math.floor(hours / 24)}d`;
}

function formatMoney(value: number): string {
  return `$${value.toFixed(value >= 10 ? 0 : 2)}`;
}

function leadLabelById(leadsRows: readonly DashboardLeadRow[]): Map<string, string> {
  return new Map(
    leadsRows.map((lead) => [lead.id, `${lead.company} - ${lead.roleTitle}`]),
  );
}

function currentSpendByTier(
  agentRunRows: readonly DashboardAgentRunRow[],
  now: Date,
): Record<Tier, number> {
  const start = monthStart(now);
  const spend = {
    director: 0,
    manager: 0,
    worker: 0,
  };

  for (const run of agentRunRows) {
    if (run.createdAt >= start) {
      spend[run.tier] += numeric(run.costUsd);
    }
  }

  return spend;
}

function budgetSummary(agentRunRows: readonly DashboardAgentRunRow[], now: Date): BudgetSummary {
  const spend = currentSpendByTier(agentRunRows, now);
  const current = Number(
    (spend.director + spend.manager + spend.worker).toFixed(2),
  );
  const limit = monthlyBudgetLimitUsd({
    LLM_MONTHLY_BUDGET_USD: process.env.LLM_MONTHLY_BUDGET_USD,
  });

  return {
    current,
    limit,
    label: "LLM spend",
    tone: current / limit >= 0.8 ? "warning" : "accent",
    caption:
      current / limit >= 1
        ? "Briefs and notes are paused by budget guard"
        : "Briefs pause first above budget",
  };
}

function reviewAudit(
  reviewsRows: readonly DashboardReviewRow[],
  taskId: string,
): string {
  const taskReviews = reviewsRows.filter((review) => review.taskId === taskId);

  if (taskReviews.length === 0) {
    return "No review yet";
  }

  const latest = [...taskReviews].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  )[0];
  return `${taskReviews.length} review${taskReviews.length === 1 ? "" : "s"} - ${latest.verdict}`;
}

const supersededTransactionFailure = "Cannot read properties of undefined (reading 'session')";
const localCodexQuotaFailure = "Local Codex usage limit reached";

function isSupersededTransactionFailure(error: string | null): boolean {
  return error?.includes(supersededTransactionFailure) ?? false;
}

function isLocalCodexQuotaFailure(error: string | null): boolean {
  return error?.includes(localCodexQuotaFailure) ?? false;
}

function buildTaskRows({
  leadsRows,
  now,
  reviewsRows,
  taskRows,
}: {
  leadsRows: readonly DashboardLeadRow[];
  now: Date;
  reviewsRows: readonly DashboardReviewRow[];
  taskRows: readonly DashboardTaskRow[];
}): OpsTaskSummary[] {
  const labels = leadLabelById(leadsRows);

  return [...taskRows]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, 8)
    .map((task) => ({
      task: task.type,
      lead: task.leadId ? (labels.get(task.leadId) ?? "Unknown lead") : "System",
      tier: task.assignedTier,
      status: task.status,
      age: formatAge(now, task.createdAt),
      reviewAudit: reviewAudit(reviewsRows, task.id),
    }));
}

function buildJobHealth(
  jobRunRows: readonly DashboardJobRunRow[],
  now: Date,
): JobHealthSummary[] {
  return KNOWN_JOBS.map((job) => {
    const latest = jobRunRows
      .filter((run) => run.job === job)
      .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())[0];

    if (!latest) {
      return {
        job,
        status: "not_run",
        lastRun: "never",
      };
    }

    if (latest.status === "failed" && isSupersededTransactionFailure(latest.error)) {
      return {
        job,
        status: "recovered",
        lastRun: `${formatAge(now, latest.startedAt)} - fixed in the current build`,
      };
    }

    if (latest.status === "failed" && isLocalCodexQuotaFailure(latest.error)) {
      return {
        job,
        status: "paused",
        lastRun: `${formatAge(now, latest.startedAt)} - waiting for Local Codex`,
      };
    }

    return { job, status: latest.status, lastRun: formatAge(now, latest.startedAt) };
  });
}

function buildEscalations({
  agentRunRows,
  jobRunRows,
  now,
  taskRows,
}: {
  agentRunRows: readonly DashboardAgentRunRow[];
  jobRunRows: readonly DashboardJobRunRow[];
  now: Date;
  taskRows: readonly DashboardTaskRow[];
}): EscalationSummary[] {
  const escalations: EscalationSummary[] = taskRows
    .filter((task) =>
      ["escalated", "failed", "human_flagged", "rework"].includes(task.status),
    )
    .slice(0, 3)
    .map((task) => ({
      title: `${task.type} needs attention`,
      body: `${task.status} task has been waiting ${formatAge(now, task.createdAt)}.`,
    }));
  const budget = budgetSummary(agentRunRows, now);

  if (budget.current / budget.limit >= 0.8) {
    escalations.push({
      title: "Budget watch",
      body: `${formatMoney(budget.current)} of ${formatMoney(budget.limit)} monthly LLM budget is used.`,
    });
  }

  const failedJob = [...jobRunRows]
    .filter(
      (run) =>
        run.status === "failed" &&
        !isSupersededTransactionFailure(run.error) &&
        !isLocalCodexQuotaFailure(run.error),
    )
    .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())[0];

  if (failedJob) {
    escalations.push({
      title: `${failedJob.job} failed`,
      body: failedJob.error ?? "Latest job run ended in failed state.",
    });
  }

  return escalations.length > 0
    ? escalations.slice(0, 4)
    : [
        {
          title: "No active escalations",
          body: "No failed, escalated, or human-flagged items are visible in the database.",
        },
      ];
}

function buildAgents(rows: {
  agentRuns: readonly DashboardAgentRunRow[];
  tasks: readonly DashboardTaskRow[];
}): AgentProfile[] {
  const profiles: Array<Omit<AgentProfile, "status"> & { tier: Tier }> = [
    { name: "Director", role: "Weekly strategy and escalations", tier: "director" },
    { name: "Manager", role: "Review and rework control", tier: "manager" },
    { name: "Worker", role: "Scoring, briefs, parsing, drafts", tier: "worker" },
  ];

  return profiles.map((profile) => {
    const latestRun = rows.agentRuns
      .filter((run) => run.tier === profile.tier)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
    const hasEscalation = rows.tasks.some(
      (task) =>
        task.assignedTier === profile.tier &&
        ["escalated", "failed", "human_flagged", "rework"].includes(task.status),
    );

    return {
      ...profile,
      status: hasEscalation
        ? "escalation"
        : latestRun?.status === "running"
          ? "working"
          : latestRun?.status === "failed"
            ? "error"
            : latestRun
              ? "online"
              : "offline",
    };
  });
}

function buildActivity(
  eventRows: readonly DashboardEventRow[],
  now: Date,
): ActivityItem[] {
  const activityTypes = new Set<ActivityItem["type"]>([
    "call_booked",
    "reply_detected",
    "resume_click",
  ]);

  return [...eventRows]
    .filter((event) => activityTypes.has(event.type as ActivityItem["type"]))
    .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())
    .slice(0, 6)
    .map((event) => ({
      id: event.id,
      type: event.type as ActivityItem["type"],
      title:
        event.type === "call_booked"
          ? "Call booked"
          : event.type === "reply_detected"
            ? "Reply detected"
            : "Resume click",
      time: formatAge(now, event.occurredAt),
    }));
}

export function buildOpsSnapshotFromRows(
  rows: OpsRows,
  now = new Date(),
): OpsDashboardSnapshot {
  return {
    agents: buildAgents(rows),
    activity: buildActivity(rows.events, now),
    budget: budgetSummary(rows.agentRuns, now),
    escalations: buildEscalations({
      agentRunRows: rows.agentRuns,
      jobRunRows: rows.jobRuns,
      now,
      taskRows: rows.tasks,
    }),
    jobHealth: buildJobHealth(rows.jobRuns, now),
    taskRows: buildTaskRows({
      leadsRows: rows.leads,
      now,
      reviewsRows: rows.reviews,
      taskRows: rows.tasks,
    }),
  };
}

function stat({
  icon,
  label,
  value,
}: Pick<StatMetric, "icon" | "label" | "value">): StatMetric {
  return {
    icon,
    label,
    value,
    trend: "Live database",
    trendDirection: "neutral",
  };
}

function bookedCallCount(
  leadRows: readonly DashboardLeadRow[],
  eventRows: readonly DashboardEventRow[],
): number {
  const bookedLeadIds = new Set(
    leadRows
      .filter((lead) =>
        ["closed_won", "discovery_done", "meeting_booked", "negotiating"].includes(
          lead.stage,
        ),
      )
      .map((lead) => lead.id),
  );

  for (const event of eventRows) {
    if (event.type === "call_booked") {
      bookedLeadIds.add(event.leadId);
    }
  }

  return bookedLeadIds.size;
}

function responseRate(
  leadRows: readonly DashboardLeadRow[],
  eventRows: readonly DashboardEventRow[],
): string {
  const replies = eventRows.filter((event) => event.type === "reply_detected").length;
  const contacted = leadRows.filter(
    (lead) =>
      lead.sequenceStep > 0 ||
      ["closed_lost", "closed_won", "discovery_done", "meeting_booked", "negotiating", "replied"].includes(
        lead.stage,
      ),
  ).length;

  if (contacted === 0) {
    return "0.0%";
  }

  return `${((replies / contacted) * 100).toFixed(1)}%`;
}

function buildSpendBreakdown(
  agentRunRows: readonly DashboardAgentRunRow[],
  now: Date,
): string[] {
  const spend = currentSpendByTier(agentRunRows, now);

  return [
    `Worker ${formatMoney(spend.worker)}`,
    `Manager ${formatMoney(spend.manager)}`,
    `Director ${formatMoney(spend.director)}`,
  ];
}

function buildGoldenEvalSummary(
  artifacts: readonly DashboardArtifactRow[],
): StatsDashboardSnapshot["goldenEval"] {
  const validArtifacts: Array<{
    artifact: DashboardArtifactRow;
    parsed: ReturnType<typeof goldenEvalArtifactSchema.parse>;
  }> = [];

  for (const artifact of artifacts) {
    if (artifact.kind !== "golden_eval") continue;
    const parsed = goldenEvalArtifactSchema.safeParse(artifact.payload);
    if (parsed.success) validArtifacts.push({ artifact, parsed: parsed.data });
  }

  validArtifacts.sort(
    (left, right) => left.artifact.periodEnd.getTime() - right.artifact.periodEnd.getTime(),
  );
  const latest = validArtifacts.at(-1);

  if (!latest) {
    return {
      passRate: "Unavailable",
      label: "No golden eval runs yet",
      breakdown: ["No persisted golden-eval artifact is present."],
      trend: [],
    };
  }

  const byAgent = new Map<string, { passed: number; total: number }>();
  for (const result of latest.parsed.results) {
    const current = byAgent.get(result.agent) ?? { passed: 0, total: 0 };
    current.passed += result.passed ? 1 : 0;
    current.total += 1;
    byAgent.set(result.agent, current);
  }

  return {
    passRate: `${Math.round(latest.parsed.passRate * 100)}%`,
    label: `${latest.parsed.passed} of ${latest.parsed.total} fixtures passed`,
    breakdown: [...byAgent.entries()].map(
      ([agent, summary]) => `${agent}: ${summary.passed}/${summary.total}`,
    ),
    trend: validArtifacts.slice(-8).map(({ artifact, parsed }) => ({
      date: artifact.periodEnd.toISOString().slice(0, 10),
      passRate: Math.round(parsed.passRate * 100),
    })),
  };
}

function buildDirectorReportSummary(
  rows: StatsRows,
  now: Date,
): StatsDashboardSnapshot["directorReport"] {
  const latestArtifact = [...(rows.artifacts ?? [])]
    .filter((artifact) => artifact.kind === "director_report")
    .sort((a, b) => b.periodEnd.getTime() - a.periodEnd.getTime())[0];
  const parsed = latestArtifact ? directorReportSchema.safeParse(latestArtifact.payload) : null;
  if (parsed?.success) {
    return {
      summary: parsed.data.summary,
      recommendations: parsed.data.recommendations.map((recommendation, index) => {
        const recommendationKey = directorRecommendationKey(index);
        return {
          title: recommendation.title,
          body: `${recommendation.action} Approval required: ${recommendation.approvalRequired ? "yes" : "no"}.`,
          ...(latestArtifact.id
            ? {
                artifactId: latestArtifact.id,
                decision: parsed.data.decisions[recommendationKey],
                recommendationKey,
              }
            : {}),
        };
      }),
    };
  }
  const latestDirectorTask = rows.tasks.filter((task) => task.type === "weekly_review").sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
  const reviewFailures = rows.reviews.filter((review) =>
    ["escalate", "reject", "rework"].includes(review.verdict),
  ).length;
  const flaggedTasks = rows.tasks.filter((task) =>
    ["escalated", "human_flagged", "rework"].includes(task.status),
  ).length;
  const recommendations: EscalationSummary[] = [];

  if (reviewFailures > 0) {
    recommendations.push({
      title: "Review failures",
      body: `${reviewFailures} manager or director reviews need follow-up.`,
    });
  }

  if (flaggedTasks > 0) {
    recommendations.push({
      title: "Task escalations",
      body: `${flaggedTasks} active tasks are escalated, human-flagged, or in rework.`,
    });
  }

  const budget = budgetSummary(rows.agentRuns, now);
  if (budget.current / budget.limit >= 0.8) {
    recommendations.push({
      title: "Budget guard",
      body: "Worker-model budget is near the monthly limit.",
    });
  }

  return {
    summary: latestDirectorTask
      ? `Latest weekly_review task is ${latestDirectorTask.status}${latestDirectorTask.outputRef ? ` with ${latestDirectorTask.outputRef}` : ""}.`
      : "No Director weekly report has been produced yet.",
    recommendations:
      recommendations.length > 0
        ? recommendations.slice(0, 3)
        : [
            {
              title: "No recommendations available",
              body: "Director report data is not present in tasks or reviews yet.",
            },
          ],
  };
}

export function buildStatsSnapshotFromRows(
  rows: StatsRows,
  now = new Date(),
): StatsDashboardSnapshot {
  const recentEvents = rows.events.filter(
    (event) => event.occurredAt >= recentWindowStart(now),
  );
  const monthRuns = rowsSince(rows.agentRuns, monthStart(now));
  const monthSpend = monthRuns.reduce((sum, run) => sum + numeric(run.costUsd), 0);
  const bookedCalls = bookedCallCount(rows.leads, rows.events);
  const applications = rows.leads.filter((lead) => lead.appliedViaPortal).length;
  const replies = rows.events.filter((event) => event.type === "reply_detected").length;
  const offers = rows.leads.filter((lead) => lead.stage === "closed_won").length;
  const spend = budgetSummary(rows.agentRuns, now);

  return {
    stats: [
      stat({ label: "Applications", value: String(applications), icon: "file" }),
      stat({ label: "Interviews", value: String(bookedCalls), icon: "calendar" }),
      stat({ label: "Replies", value: String(replies), icon: "reply" }),
      stat({ label: "Offers", value: String(offers), icon: "offer" }),
      stat({
        label: "Response rate",
        value: responseRate(rows.leads, rows.events),
        icon: "rate",
      }),
    ],
    spend: {
      ...spend,
      breakdown: buildSpendBreakdown(rows.agentRuns, now),
    },
    costPerBookedCall:
      bookedCalls > 0
        ? {
            value: formatMoney(monthSpend / bookedCalls),
            body: `Based on ${formatMoney(monthSpend)} current-month agent spend and ${bookedCalls} booked call${bookedCalls === 1 ? "" : "s"}.`,
          }
        : {
            value: "Unavailable",
            body: "No booked calls are visible in leads or call_booked events yet.",
          },
    goldenEval: buildGoldenEvalSummary(rows.artifacts ?? []),
    directorReport: buildDirectorReportSummary(
      {
        ...rows,
        events: recentEvents,
      },
      now,
    ),
    usage: buildUsageAnalysis(rows.agentRuns, now),
  };
}

async function loadDashboardRows(): Promise<OpsRows> {
  const db = getDb();
  const [leadRows, taskRows, reviewRows, agentRunRows, jobRunRows, eventRows, artifactRows] =
    await Promise.all([
      db
        .select({
          id: leads.id,
          company: leads.company,
          roleTitle: leads.roleTitle,
          stage: leads.stage,
          sequenceStep: leads.sequenceStep,
          appliedViaPortal: leads.appliedViaPortal,
          createdAt: leads.createdAt,
        })
        .from(leads),
      db
        .select({
          id: tasks.id,
          leadId: tasks.leadId,
          type: tasks.type,
          status: tasks.status,
          assignedTier: tasks.assignedTier,
          outputRef: tasks.outputRef,
          createdAt: tasks.createdAt,
        })
        .from(tasks),
      db
        .select({
          taskId: reviews.taskId,
          verdict: reviews.verdict,
          createdAt: reviews.createdAt,
        })
        .from(reviews),
      db
        .select({
          job: agentRuns.job,
          tier: agentRuns.tier,
          provider: agentRuns.provider,
          model: agentRuns.model,
          promptTokens: agentRuns.promptTokens,
          completionTokens: agentRuns.completionTokens,
          promptChars: agentRuns.promptChars,
          maxOutputTokens: agentRuns.maxOutputTokens,
          usageSource: agentRuns.usageSource,
          costSource: agentRuns.costSource,
          costUsd: agentRuns.costUsd,
          latencyMs: agentRuns.latencyMs,
          status: agentRuns.status,
          createdAt: agentRuns.createdAt,
        })
        .from(agentRuns),
      db
        .select({
          job: jobRuns.job,
          status: jobRuns.status,
          startedAt: jobRuns.startedAt,
          finishedAt: jobRuns.finishedAt,
          error: jobRuns.error,
          itemsProcessed: jobRuns.itemsProcessed,
        })
        .from(jobRuns),
      db
        .select({
          id: events.id,
          leadId: events.leadId,
          type: events.type,
          occurredAt: events.occurredAt,
        })
      .from(events),
      db.select({ id: systemArtifacts.id, kind: systemArtifacts.kind, payload: systemArtifacts.payload, periodStart: systemArtifacts.periodStart, periodEnd: systemArtifacts.periodEnd, taskId: systemArtifacts.taskId }).from(systemArtifacts),
    ]);

  return {
    leads: leadRows,
    tasks: taskRows,
    reviews: reviewRows,
    agentRuns: agentRunRows,
    jobRuns: jobRunRows,
    events: eventRows,
    artifacts: artifactRows,
  };
}

export async function getOpsDashboardSnapshot(
  now = new Date(),
): Promise<OpsDashboardSnapshot> {
  try {
    return buildOpsSnapshotFromRows(await loadDashboardRows(), now);
  } catch (error) {
    return {
      ...buildOpsSnapshotFromRows(
        {
          leads: [],
          tasks: [],
          reviews: [],
          agentRuns: [],
          jobRuns: [],
          events: [],
        },
        now,
      ),
      unavailableReason: unavailableMessage(error),
    };
  }
}

export async function getStatsDashboardSnapshot(
  now = new Date(),
): Promise<StatsDashboardSnapshot> {
  try {
    return buildStatsSnapshotFromRows(await loadDashboardRows(), now);
  } catch (error) {
    return {
      ...buildStatsSnapshotFromRows(
        {
          leads: [],
          tasks: [],
          reviews: [],
          agentRuns: [],
          jobRuns: [],
          events: [],
        },
        now,
      ),
      unavailableReason: unavailableMessage(error),
    };
  }
}
