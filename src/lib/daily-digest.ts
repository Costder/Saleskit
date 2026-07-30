import { z } from "zod";
import { isMonthlyBudgetExceeded, monthlySpendUsd } from "./budget";

type DailyDigestRows = {
  drafts: Array<{ status: string }>;
  events: Array<{ occurredAt: Date; type: string }>;
  reviews: Array<{ createdAt: Date; verdict: string }>;
  runs: Array<{ costUsd: number | string; createdAt: Date }>;
  settings: { dailySendCap: number } | null;
  tasks: Array<{ status: string }>;
  touches: Array<{ direction: string; sentAt: Date }>;
};

export type DailyDigestSnapshot = {
  budget: {
    exceeded: boolean;
    limit: number;
    spent: number;
  };
  date: string;
  queue: {
    approved: number;
    attention: number;
    pendingDrafts: number;
    queued: number;
  };
  sends: {
    cap: number;
    sent: number;
  };
  signals: {
    replies: number;
    resumeClicks: number;
  };
};

export function phoenixDate(value: Date): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Phoenix",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);
  const values = new Map(parts.map((part) => [part.type, part.value]));
  const year = values.get("year");
  const month = values.get("month");
  const day = values.get("day");

  if (!year || !month || !day) {
    throw new Error("Phoenix date formatting failed");
  }

  return `${year}-${month}-${day}`;
}

function isOnDate(value: Date, date: string): boolean {
  return phoenixDate(value) === date;
}

export function buildDailyDigestSnapshot(
  rows: DailyDigestRows,
  now: Date,
  budgetLimitUsd: number,
): DailyDigestSnapshot {
  const date = phoenixDate(now);
  const todayEvents = rows.events.filter((event) => isOnDate(event.occurredAt, date));
  const todayTouches = rows.touches.filter((touch) => isOnDate(touch.sentAt, date));

  return {
    date,
    queue: {
      pendingDrafts: rows.drafts.filter((draft) => draft.status === "pending_review").length,
      queued: rows.tasks.filter((task) => task.status === "queued").length,
      approved: rows.tasks.filter((task) => task.status === "approved").length,
      attention: rows.tasks.filter((task) =>
        ["escalated", "human_flagged", "rework"].includes(task.status),
      ).length,
    },
    sends: {
      sent: todayTouches.filter((touch) => touch.direction === "outbound").length,
      cap: rows.settings?.dailySendCap ?? 8,
    },
    signals: {
      replies: todayEvents.filter((event) => event.type === "reply_detected").length,
      resumeClicks: todayEvents.filter((event) => event.type === "resume_click").length,
    },
    budget: {
      spent: monthlySpendUsd({ now, runs: rows.runs }),
      limit: budgetLimitUsd,
      exceeded: isMonthlyBudgetExceeded({
        budgetUsd: budgetLimitUsd,
        now,
        runs: rows.runs,
      }),
    },
  };
}

const dailyDigestNarrativeSchema = z
  .object({
    narrative: z.string().trim().min(1).max(800),
  })
  .strict()
  .refine(
    ({ narrative }) =>
      narrative.split(/[.!?]+/).filter((sentence) => sentence.trim()).length === 3,
    "daily digest narrative must contain exactly three sentences",
  );

export type DailyDigestNarrative = z.infer<typeof dailyDigestNarrativeSchema>;

export function validateDailyDigestNarrative(output: unknown): DailyDigestNarrative {
  return dailyDigestNarrativeSchema.parse(output);
}

export function deterministicDigestNarrative(snapshot: DailyDigestSnapshot): string {
  return `${snapshot.queue.pendingDrafts} drafts await review and ${snapshot.queue.queued} tasks are queued. ${snapshot.signals.replies} replies and ${snapshot.signals.resumeClicks} resume clicks arrived today, with ${snapshot.sends.sent} of ${snapshot.sends.cap} daily sends logged. Monthly model spend is $${snapshot.budget.spent.toFixed(2)} against the $${snapshot.budget.limit.toFixed(2)} budget.`;
}
