import { getDb } from "@/db/client";
import { leads, notes, settings, touches } from "@/db/schema";
import { phoenixDate } from "./daily-digest";
import type { LeadSummary } from "./lead-summary";

type PipelineLeadRow = {
  company: string;
  companyDomain: string | null;
  contactName: string | null;
  contactRole: string | null;
  createdAt: Date;
  id: string;
  nextTouchDate: Date | null;
  roleTitle: string;
  roleTrack: LeadSummary["roleTrack"];
  sequenceStep: number;
  source: LeadSummary["source"];
  stage: LeadSummary["stage"];
};

export type PipelineSnapshot = {
  leads: LeadSummary[];
  weeklyQuotaTarget: number;
  weeklySends: number;
  unavailableReason?: string;
};

function formatAge(now: Date, createdAt: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - createdAt.getTime()) / 60_000));

  if (minutes < 1) {
    return "Added now";
  }

  if (minutes < 60) {
    return `Added ${minutes}m ago`;
  }

  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `Added ${hours}h ago`;
  }

  return `Added ${Math.floor(hours / 24)}d ago`;
}

function dateOnly(value: Date): string {
  return phoenixDate(value);
}

function mondayForPhoenixDate(date: string): string {
  const midnight = new Date(`${date}T00:00:00.000Z`);
  const weekday = midnight.getUTCDay();
  const daysSinceMonday = (weekday + 6) % 7;
  midnight.setUTCDate(midnight.getUTCDate() - daysSinceMonday);
  return midnight.toISOString().slice(0, 10);
}

function leadLabel({ lead, now, today }: { lead: PipelineLeadRow; now: Date; today: string }): string {
  if (lead.stage === "in_sequence") {
    const nextTouchDate = lead.nextTouchDate ? dateOnly(lead.nextTouchDate) : null;
    const nextStep = lead.sequenceStep + 1;
    return nextTouchDate && nextTouchDate <= today
      ? `Step ${nextStep} due`
      : `Step ${nextStep} scheduled`;
  }

  return formatAge(now, lead.createdAt);
}

export function buildPipelineSnapshotFromRows(
  {
    leadRows,
    noteRows,
    settingsRow,
    touchRows,
  }: {
    leadRows: readonly PipelineLeadRow[];
    noteRows: readonly { leadId: string }[];
    settingsRow: { weeklyQuotaTarget: number } | null;
    touchRows: readonly { direction: "inbound" | "outbound"; sentAt: Date }[];
  },
  now = new Date(),
): PipelineSnapshot {
  const today = phoenixDate(now);
  const monday = mondayForPhoenixDate(today);
  const notesByLead = new Map<string, number>();

  for (const note of noteRows) {
    notesByLead.set(note.leadId, (notesByLead.get(note.leadId) ?? 0) + 1);
  }

  return {
    leads: [...leadRows]
      .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())
      .map((lead) => ({
        addedLabel: leadLabel({ lead, now, today }),
        company: lead.company,
        companyDomain: lead.companyDomain,
        contact: lead.contactName ?? lead.contactRole ?? "Hiring team",
        id: lead.id,
        notesCount: notesByLead.get(lead.id) ?? 0,
        roleTitle: lead.roleTitle,
        roleTrack: lead.roleTrack,
        source: lead.source,
        stage: lead.stage,
      })),
    weeklyQuotaTarget: settingsRow?.weeklyQuotaTarget ?? 20,
    weeklySends: touchRows.filter(
      (touch) => touch.direction === "outbound" && dateOnly(touch.sentAt) >= monday,
    ).length,
  };
}

export async function getPipelineSnapshot(now = new Date()): Promise<PipelineSnapshot> {
  if (!process.env.DATABASE_URL) {
    return {
      leads: [],
      unavailableReason: "Database is not configured.",
      weeklyQuotaTarget: 20,
      weeklySends: 0,
    };
  }

  try {
    const db = getDb();
    const [leadRows, noteRows, settingsRows, touchRows] = await Promise.all([
      db
        .select({
          company: leads.company,
          companyDomain: leads.companyDomain,
          contactName: leads.contactName,
          contactRole: leads.contactRole,
          createdAt: leads.createdAt,
          id: leads.id,
          nextTouchDate: leads.nextTouchDate,
          roleTitle: leads.roleTitle,
          roleTrack: leads.roleTrack,
          sequenceStep: leads.sequenceStep,
          source: leads.source,
          stage: leads.stage,
        })
        .from(leads),
      db.select({ leadId: notes.leadId }).from(notes),
      db.select({ weeklyQuotaTarget: settings.weeklyQuotaTarget }).from(settings).limit(1),
      db.select({ direction: touches.direction, sentAt: touches.sentAt }).from(touches),
    ]);

    return buildPipelineSnapshotFromRows(
      {
        leadRows,
        noteRows,
        settingsRow: settingsRows[0] ?? null,
        touchRows,
      },
      now,
    );
  } catch (error) {
    return {
      leads: [],
      unavailableReason:
        error instanceof Error ? error.message : "Pipeline data is unavailable.",
      weeklyQuotaTarget: 20,
      weeklySends: 0,
    };
  }
}
