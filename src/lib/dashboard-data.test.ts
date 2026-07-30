import { describe, expect, test } from "vitest";
import {
  buildOpsSnapshotFromRows,
  buildStatsSnapshotFromRows,
  type DashboardAgentRunRow,
  type DashboardEventRow,
  type DashboardJobRunRow,
  type DashboardLeadRow,
  type DashboardReviewRow,
  type DashboardTaskRow,
} from "./dashboard-data";

const now = new Date("2026-07-09T12:00:00.000Z");

const leads: DashboardLeadRow[] = [
  {
    id: "lead-1",
    company: "Acme AI",
    roleTitle: "Forward Deployed Engineer",
    stage: "in_sequence",
    sequenceStep: 1,
    appliedViaPortal: true,
    createdAt: new Date("2026-07-09T08:00:00.000Z"),
  },
  {
    id: "lead-2",
    company: "Modal",
    roleTitle: "AI Solutions Engineer",
    stage: "meeting_booked",
    sequenceStep: 2,
    appliedViaPortal: false,
    createdAt: new Date("2026-07-08T08:00:00.000Z"),
  },
  {
    id: "lead-3",
    company: "Mercor",
    roleTitle: "Applied AI Engineer",
    stage: "closed_won",
    sequenceStep: 3,
    appliedViaPortal: false,
    createdAt: new Date("2026-07-07T08:00:00.000Z"),
  },
];

const tasks: DashboardTaskRow[] = [
  {
    id: "task-1",
    leadId: "lead-1",
    type: "draft",
    status: "human_flagged",
    assignedTier: "manager",
    outputRef: null,
    createdAt: new Date("2026-07-09T11:30:00.000Z"),
  },
  {
    id: "task-2",
    leadId: null,
    type: "weekly_review",
    status: "produced",
    assignedTier: "director",
    outputRef: "director-report:2026-07-09",
    createdAt: new Date("2026-07-09T10:00:00.000Z"),
  },
];

const reviews: DashboardReviewRow[] = [
  {
    taskId: "task-1",
    verdict: "rework",
    createdAt: new Date("2026-07-09T11:45:00.000Z"),
  },
];

const agentRuns: DashboardAgentRunRow[] = [
  {
    job: "golden-eval",
    tier: "worker",
    status: "success",
    costUsd: "1.25",
    createdAt: new Date("2026-07-09T09:00:00.000Z"),
  },
  {
    job: "golden-eval",
    tier: "worker",
    status: "failed",
    costUsd: "0.75",
    createdAt: new Date("2026-07-09T10:00:00.000Z"),
  },
  {
    job: "weekly-review",
    tier: "director",
    status: "success",
    costUsd: "0.50",
    createdAt: new Date("2026-07-09T10:30:00.000Z"),
  },
];

const jobRuns: DashboardJobRunRow[] = [
  {
    job: "ingest-hn",
    status: "success",
    startedAt: new Date("2026-07-09T11:00:00.000Z"),
    finishedAt: new Date("2026-07-09T11:01:00.000Z"),
    error: null,
    itemsProcessed: 3,
  },
];

const events: DashboardEventRow[] = [
  {
    id: "event-1",
    leadId: "lead-1",
    type: "reply_detected",
    occurredAt: new Date("2026-07-09T11:55:00.000Z"),
  },
  {
    id: "event-2",
    leadId: "lead-2",
    type: "call_booked",
    occurredAt: new Date("2026-07-09T10:00:00.000Z"),
  },
];

const artifacts = [
  {
    kind: "golden_eval" as const,
    payload: {
      managerVerdict: "pass" as const,
      passRate: 0.5,
      passed: 1,
      results: [
        { agent: "scorer", fixtureId: "score-1", passed: true, reason: "matched" },
        { agent: "drafter", fixtureId: "draft-1", passed: false, reason: "too long" },
      ],
      total: 2,
    },
    periodStart: new Date("2026-07-07T00:00:00.000Z"),
    periodEnd: new Date("2026-07-07T00:00:00.000Z"),
  },
];

const rows = {
  leads,
  tasks,
  reviews,
  agentRuns,
  jobRuns,
  events,
  artifacts,
};

describe("dashboard data snapshots", () => {
  test("builds ops task, budget, job, escalation, and activity summaries from rows", () => {
    const snapshot = buildOpsSnapshotFromRows(rows, now);

    expect(snapshot.taskRows[0]).toEqual(
      expect.objectContaining({
        task: "draft",
        lead: "Acme AI - Forward Deployed Engineer",
        status: "human_flagged",
        age: "30m",
        reviewAudit: "1 review - rework",
      }),
    );
    expect(snapshot.budget.current).toBe(2.5);
    expect(snapshot.jobHealth.find((job) => job.job === "ingest-hn")).toEqual(
      expect.objectContaining({ status: "success", lastRun: "1h" }),
    );
    expect(snapshot.escalations[0]?.title).toBe("draft needs attention");
    expect(snapshot.activity[0]).toEqual(
      expect.objectContaining({
        type: "reply_detected",
        title: "Reply detected",
        time: "5m",
      }),
    );
  });

  test("marks a superseded transaction failure as recovered without surfacing its raw error", () => {
    const snapshot = buildOpsSnapshotFromRows(
      {
        ...rows,
        jobRuns: [
          {
            job: "research-leads",
            status: "failed",
            startedAt: new Date("2026-07-09T11:30:00.000Z"),
            finishedAt: new Date("2026-07-09T11:31:00.000Z"),
            error: "Cannot read properties of undefined (reading 'session')",
            itemsProcessed: 0,
          },
        ],
      },
      now,
    );

    expect(snapshot.jobHealth.find((job) => job.job === "research-leads")).toEqual(
      expect.objectContaining({
        status: "recovered",
        lastRun: "30m - fixed in the current build",
      }),
    );
    expect(snapshot.escalations.some((item) => item.body.includes("undefined"))).toBe(false);
  });

  test("describes a Local Codex quota window as paused without showing its raw diagnostic", () => {
    const snapshot = buildOpsSnapshotFromRows(
      {
        ...rows,
        jobRuns: [
          {
            job: "score-leads",
            status: "failed",
            startedAt: new Date("2026-07-09T11:30:00.000Z"),
            finishedAt: new Date("2026-07-09T11:31:00.000Z"),
            error: "Local Codex usage limit reached. Codex indicated retry after 4:31 AM.",
            itemsProcessed: 0,
          },
        ],
      },
      now,
    );

    expect(snapshot.jobHealth.find((job) => job.job === "score-leads")).toEqual(
      expect.objectContaining({
        status: "paused",
        lastRun: "30m - waiting for Local Codex",
      }),
    );
    expect(snapshot.escalations.some((item) => item.body.includes("Local Codex usage limit"))).toBe(false);
  });

  test("builds stats, spend, golden eval, and director summaries from rows", () => {
    const snapshot = buildStatsSnapshotFromRows(rows, now);

    expect(snapshot.stats.map((metric) => [metric.label, metric.value])).toEqual([
      ["Applications", "1"],
      ["Interviews", "2"],
      ["Replies", "1"],
      ["Offers", "1"],
      ["Response rate", "33.3%"],
    ]);
    expect(snapshot.spend.current).toBe(2.5);
    expect(snapshot.goldenEval.passRate).toBe("50%");
    expect(snapshot.goldenEval.trend).toEqual([
      { date: "2026-07-07", passRate: 50 },
    ]);
    expect(snapshot.costPerBookedCall.value).toBe("$1.25");
    expect(snapshot.usage.totals.runs).toBe(3);
    expect(snapshot.directorReport.summary).toContain("weekly_review task is produced");
    expect(snapshot.directorReport.recommendations[0]?.title).toBe(
      "Review failures",
    );
  });

  test("keeps the latest Director report visible when a newer golden eval exists", () => {
    const snapshot = buildStatsSnapshotFromRows(
      {
        ...rows,
        artifacts: [
          {
            id: "4eb2a3a0-43c0-4fce-9c70-30e99c3a5aaf",
            kind: "director_report" as const,
            payload: {
              summary: "Replies are improving.",
              working: ["Step two comments"],
              leaking: ["Too few first touches"],
              recommendations: [
                {
                  title: "Refresh step one",
                  rationale: "Replies improved after specific hooks.",
                  action: "Draft a prompt change for review.",
                  approvalRequired: true,
                },
              ],
            },
            periodStart: new Date("2026-06-29T00:00:00.000Z"),
            periodEnd: new Date("2026-07-05T00:00:00.000Z"),
          },
          ...artifacts,
        ],
      },
      now,
    );

    expect(snapshot.directorReport).toEqual({
      summary: "Replies are improving.",
      recommendations: [
        {
          artifactId: "4eb2a3a0-43c0-4fce-9c70-30e99c3a5aaf",
          title: "Refresh step one",
          body: "Draft a prompt change for review. Approval required: yes.",
          recommendationKey: "recommendation-0",
        },
      ],
    });
  });

  test("sorts and bounds the persisted golden-eval pass-rate history", () => {
    const snapshot = buildStatsSnapshotFromRows(
      {
        ...rows,
        artifacts: [
          ...artifacts,
          {
            kind: "golden_eval" as const,
            payload: {
              managerVerdict: "pass" as const,
              passRate: 1,
              passed: 2,
              results: [
                { agent: "scorer", fixtureId: "score-2", passed: true, reason: "matched" },
                { agent: "drafter", fixtureId: "draft-2", passed: true, reason: "matched" },
              ],
              total: 2,
            },
            periodStart: new Date("2026-07-08T00:00:00.000Z"),
            periodEnd: new Date("2026-07-08T00:00:00.000Z"),
          },
        ],
      },
      now,
    );

    expect(snapshot.goldenEval.passRate).toBe("100%");
    expect(snapshot.goldenEval.trend).toEqual([
      { date: "2026-07-07", passRate: 50 },
      { date: "2026-07-08", passRate: 100 },
    ]);
  });
});
