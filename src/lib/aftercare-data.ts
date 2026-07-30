import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { leads, relationshipMilestones } from "@/db/schema";
import { phoenixDate } from "./daily-digest";
import { relationshipAttention, type RelationshipAttention } from "./aftercare";

type RelationshipMilestoneRow = {
  blockedReason: string | null;
  company: string;
  completedAt: Date | null;
  completionEvidence: string | null;
  contactName: string | null;
  contactRole: string | null;
  dueDate: Date;
  evidenceToRecord: string;
  id: string;
  leadId: string;
  nextAction: string;
  owner: string;
  relationshipTarget: string;
  roleTitle: string;
  status: "blocked" | "completed" | "open" | "skipped";
  successCriteria: string;
  title: string;
};

export type RelationshipMilestoneView = Omit<RelationshipMilestoneRow, "dueDate"> & {
  attention: RelationshipAttention;
  dueDate: string;
};

export type RelationshipWorkspaceSnapshot = {
  attention: {
    blocked: number;
    dueToday: number;
    overdue: number;
  };
  relationships: Array<{
    company: string;
    contact: string;
    leadId: string;
    nextMilestone: RelationshipMilestoneView;
    roleTitle: string;
  }>;
  unavailableReason?: string;
};

function dateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function attentionRank(value: RelationshipAttention): number {
  if (value === "blocked") return 0;
  if (value === "overdue") return 1;
  if (value === "due_today") return 2;
  if (value === "upcoming") return 3;
  return 4;
}

export function toRelationshipMilestoneView(
  row: RelationshipMilestoneRow,
  today: string,
): RelationshipMilestoneView {
  const dueDate = dateOnly(row.dueDate);

  return {
    ...row,
    attention: relationshipAttention({ dueDate, status: row.status, today }),
    dueDate,
  };
}

export function buildRelationshipWorkspaceSnapshot(
  rows: readonly RelationshipMilestoneRow[],
  now = new Date(),
): RelationshipWorkspaceSnapshot {
  const today = phoenixDate(now);
  const milestones = rows.map((row) => toRelationshipMilestoneView(row, today));
  const actionable = milestones
    .filter((milestone) => milestone.attention !== "completed")
    .sort((left, right) => {
      const rank = attentionRank(left.attention) - attentionRank(right.attention);
      return rank !== 0 ? rank : left.dueDate.localeCompare(right.dueDate);
    });
  const nextByLead = new Map<string, RelationshipMilestoneView>();

  for (const milestone of actionable) {
    if (!nextByLead.has(milestone.leadId)) nextByLead.set(milestone.leadId, milestone);
  }

  return {
    attention: {
      blocked: actionable.filter((milestone) => milestone.attention === "blocked").length,
      dueToday: actionable.filter((milestone) => milestone.attention === "due_today").length,
      overdue: actionable.filter((milestone) => milestone.attention === "overdue").length,
    },
    relationships: [...nextByLead.values()].map((milestone) => ({
      company: milestone.company,
      contact: milestone.contactName ?? milestone.contactRole ?? milestone.relationshipTarget,
      leadId: milestone.leadId,
      nextMilestone: milestone,
      roleTitle: milestone.roleTitle,
    })),
  };
}

export async function getRelationshipWorkspaceSnapshot(
  now = new Date(),
): Promise<RelationshipWorkspaceSnapshot> {
  if (!process.env.DATABASE_URL) {
    return {
      attention: { blocked: 0, dueToday: 0, overdue: 0 },
      relationships: [],
      unavailableReason: "Database is not configured.",
    };
  }

  try {
    const rows = await getDb()
      .select({
        blockedReason: relationshipMilestones.blockedReason,
        company: leads.company,
        completedAt: relationshipMilestones.completedAt,
        completionEvidence: relationshipMilestones.completionEvidence,
        contactName: leads.contactName,
        contactRole: leads.contactRole,
        dueDate: relationshipMilestones.dueDate,
        evidenceToRecord: relationshipMilestones.evidenceToRecord,
        id: relationshipMilestones.id,
        leadId: relationshipMilestones.leadId,
        nextAction: relationshipMilestones.nextAction,
        owner: relationshipMilestones.owner,
        relationshipTarget: relationshipMilestones.relationshipTarget,
        roleTitle: leads.roleTitle,
        status: relationshipMilestones.status,
        successCriteria: relationshipMilestones.successCriteria,
        title: relationshipMilestones.title,
      })
      .from(relationshipMilestones)
      .innerJoin(leads, eq(relationshipMilestones.leadId, leads.id))
      .orderBy(asc(relationshipMilestones.dueDate));

    return buildRelationshipWorkspaceSnapshot(rows, now);
  } catch (error) {
    return {
      attention: { blocked: 0, dueToday: 0, overdue: 0 },
      relationships: [],
      unavailableReason: error instanceof Error ? error.message : "Relationship tasks are unavailable.",
    };
  }
}
