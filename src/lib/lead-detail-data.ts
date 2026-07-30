import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { briefs, drafts, events, icpEvaluations, leads, notes, relationshipMilestones, reviews, tasks, touches } from "@/db/schema";
import { relationshipAttention, type RelationshipAttention } from "./aftercare";
import { phoenixDate } from "./daily-digest";
import type { DraftReview } from "@/components/draft-review-card";
import type { IcpEvaluation } from "./icp";
import type { LeadStage } from "./types";

export type LeadDetailLead = {
  company: string;
  contactName: string | null;
  contactRole: string | null;
  id: string;
  officialApplyUrl: string | null;
  roleTitle: string;
  source: "csv" | "email_alert" | "hn" | "inbound" | "manual" | "referral" | "x";
  sourceUrl: string;
  stage: LeadStage;
};

export type LeadDetailTimelineItem =
  | {
      body: string;
      id: string;
      occurredAt: Date;
      type: "touch";
    }
  | {
      eventType: "call_booked" | "note_added" | "relationship_milestone_updated" | "reply_detected" | "resume_click" | "stage_change";
      id: string;
      metadata: Record<string, unknown>;
      occurredAt: Date;
      type: "event";
    };

export type LeadDetailSnapshot = {
  brief: { bodyMd: string; stale: boolean } | null;
  draft: DraftReview | null;
  icpEvaluation: {
    evaluatedAt: Date;
    evaluation: IcpEvaluation;
    managerVerdict: "escalate" | "pass" | "reject" | "rework";
    qualityScore: number;
  } | null;
  inbound: { packet: string; quality: string | null; response: string | null } | null;
  lead: LeadDetailLead | null;
  relationship: {
    milestones: Array<{
      attention: RelationshipAttention;
      blockedReason: string | null;
      completedAt: Date | null;
      completionEvidence: string | null;
      dueDate: string;
      evidenceToRecord: string;
      id: string;
      nextAction: string;
      owner: string;
      relationshipTarget: string;
      status: "blocked" | "completed" | "open" | "skipped";
      successCriteria: string;
      title: string;
    }>;
  } | null;
  notes: Array<{
    author: "agent" | "user";
    body: string;
    createdAt: Date;
    id: string;
    kind: "aftercare" | "ai_watchout" | "company_research" | "general" | "inbound_packet" | "inbound_quality" | "inbound_response" | "post_call" | "pre_call" | "research_quality";
  }>;
  research: { body: string; quality: string | null } | null;
  timeline: LeadDetailTimelineItem[];
  unavailableReason?: string;
};

function timelineFromRows({
  eventRows,
  touchRows,
}: {
  eventRows: Array<{
    eventType: "call_booked" | "note_added" | "relationship_milestone_updated" | "reply_detected" | "resume_click" | "stage_change";
    id: string;
    metadata: Record<string, unknown>;
    occurredAt: Date;
  }>;
  touchRows: Array<{
    bodyFinal: string;
    id: string;
    sentAt: Date;
    subject: string | null;
  }>;
}): LeadDetailTimelineItem[] {
  return [
    ...touchRows.map((touch) => ({
      body: touch.subject ? `Sent: ${touch.subject}` : touch.bodyFinal,
      id: touch.id,
      occurredAt: touch.sentAt,
      type: "touch" as const,
    })),
    ...eventRows.map((event) => ({
      eventType: event.eventType,
      id: event.id,
      metadata: event.metadata,
      occurredAt: event.occurredAt,
      type: "event" as const,
    })),
  ].sort((left, right) => right.occurredAt.getTime() - left.occurredAt.getTime());
}

export async function getLeadDetail(
  rawLeadId: string,
): Promise<LeadDetailSnapshot> {
  if (!z.string().uuid().safeParse(rawLeadId).success) {
    return {
      brief: null,
      draft: null,
      icpEvaluation: null,
      inbound: null,
      lead: null,
      notes: [],
      research: null,
      relationship: null,
      timeline: [],
    };
  }

  if (!process.env.DATABASE_URL) {
    return {
      brief: null,
      draft: null,
      icpEvaluation: null,
      inbound: null,
      lead: null,
      notes: [],
      research: null,
      relationship: null,
      timeline: [],
      unavailableReason: "Database is not configured.",
    };
  }

  try {
    const db = getDb();
    const [lead] = await db
      .select({
        company: leads.company,
        contactName: leads.contactName,
        contactRole: leads.contactRole,
        id: leads.id,
        officialApplyUrl: leads.officialApplyUrl,
        roleTitle: leads.roleTitle,
        source: leads.source,
        sourceUrl: leads.sourceUrl,
        stage: leads.stage,
      })
      .from(leads)
      .where(eq(leads.id, rawLeadId))
      .limit(1);

    if (!lead) {
      return {
        brief: null,
        draft: null,
        icpEvaluation: null,
        inbound: null,
        lead: null,
        notes: [],
        research: null,
        relationship: null,
        timeline: [],
      };
    }

    const [draftRows, briefRows, eventRows, noteRows, touchRows, icpEvaluationRows, relationshipMilestoneRows] = await Promise.all([
      db
        .select({
          body: drafts.body,
          id: drafts.id,
          model: drafts.model,
          sequenceStep: drafts.sequenceStep,
          subject: drafts.subject,
        })
        .from(drafts)
        .where(
          and(
            eq(drafts.leadId, lead.id),
            inArray(drafts.status, ["pending_review", "approved"]),
          ),
        )
        .orderBy(desc(drafts.updatedAt))
        .limit(1),
      db
        .select({ bodyMd: briefs.bodyMd, stale: briefs.stale })
        .from(briefs)
        .where(eq(briefs.leadId, lead.id))
        .limit(1),
      db
        .select({
          eventType: events.type,
          id: events.id,
          metadata: events.metadata,
          occurredAt: events.occurredAt,
        })
        .from(events)
        .where(eq(events.leadId, lead.id))
        .orderBy(desc(events.occurredAt))
        .limit(20),
      db
        .select({
          author: notes.author,
          body: notes.body,
          createdAt: notes.createdAt,
          id: notes.id,
          kind: notes.kind,
        })
        .from(notes)
        .where(eq(notes.leadId, lead.id))
        .orderBy(desc(notes.createdAt))
        .limit(20),
      db
        .select({
          bodyFinal: touches.bodyFinal,
          id: touches.id,
          sentAt: touches.sentAt,
          subject: touches.subject,
        })
        .from(touches)
        .where(eq(touches.leadId, lead.id))
        .orderBy(desc(touches.sentAt))
        .limit(20),
      db
        .select({
          evaluatedAt: icpEvaluations.evaluatedAt,
          evaluation: icpEvaluations.evaluation,
          managerVerdict: icpEvaluations.managerVerdict,
          qualityScore: icpEvaluations.qualityScore,
        })
        .from(icpEvaluations)
        .where(eq(icpEvaluations.leadId, lead.id))
        .orderBy(desc(icpEvaluations.evaluatedAt))
        .limit(1),
      db
        .select({
          blockedReason: relationshipMilestones.blockedReason,
          completedAt: relationshipMilestones.completedAt,
          completionEvidence: relationshipMilestones.completionEvidence,
          dueDate: relationshipMilestones.dueDate,
          evidenceToRecord: relationshipMilestones.evidenceToRecord,
          id: relationshipMilestones.id,
          nextAction: relationshipMilestones.nextAction,
          owner: relationshipMilestones.owner,
          relationshipTarget: relationshipMilestones.relationshipTarget,
          status: relationshipMilestones.status,
          successCriteria: relationshipMilestones.successCriteria,
          title: relationshipMilestones.title,
        })
        .from(relationshipMilestones)
        .where(eq(relationshipMilestones.leadId, lead.id))
        .orderBy(relationshipMilestones.dueDate),
    ]);
    const draft = draftRows[0];
    const brief = briefRows[0];
    const researchNote = noteRows.find(
      (note) => note.author === "agent" && note.kind === "company_research",
    );
    const qualityNote = noteRows.find(
      (note) => note.author === "agent" && note.kind === "research_quality",
    );
    const inboundPacketNote = noteRows.find(
      (note) => note.author === "agent" && note.kind === "inbound_packet",
    );
    const inboundResponseNote = noteRows.find(
      (note) => note.author === "agent" && note.kind === "inbound_response",
    );
    const inboundQualityNote = noteRows.find(
      (note) => note.author === "agent" && note.kind === "inbound_quality",
    );

    let reviewMetadata: Pick<DraftReview, "reviewerVerdict" | "reworkCount"> = {
      reviewerVerdict: "Manager review pending",
      reworkCount: 0,
    };

    if (draft) {
      const [task] = await db
        .select({ id: tasks.id, reworkCount: tasks.reworkCount })
        .from(tasks)
        .where(
          and(
            eq(tasks.leadId, lead.id),
            eq(tasks.type, "draft"),
            eq(tasks.outputRef, `draft:${lead.id}:${draft.sequenceStep}`),
          ),
        )
        .orderBy(desc(tasks.updatedAt))
        .limit(1);

      if (task) {
        const [review] = await db
          .select({ verdict: reviews.verdict })
          .from(reviews)
          .where(eq(reviews.taskId, task.id))
          .orderBy(desc(reviews.createdAt))
          .limit(1);

        reviewMetadata = {
          reviewerVerdict: review?.verdict ?? "Manager review pending",
          reworkCount: task.reworkCount,
        };
      }
    }

    return {
      brief: brief ?? null,
      draft: draft
        ? {
            body: draft.body,
            id: draft.id,
            makerModel: draft.model,
            subject: draft.subject,
            ...reviewMetadata,
          }
        : null,
      lead,
      icpEvaluation: icpEvaluationRows[0] ?? null,
      notes: noteRows.filter(
        (note) =>
          note.kind !== "company_research" &&
          note.kind !== "research_quality" &&
          note.kind !== "inbound_packet" &&
          note.kind !== "inbound_response" &&
          note.kind !== "inbound_quality",
      ),
      inbound: inboundPacketNote
        ? {
            packet: inboundPacketNote.body,
            quality: inboundQualityNote?.body ?? null,
            response: inboundResponseNote?.body ?? null,
          }
        : null,
      relationship: relationshipMilestoneRows.length
        ? {
            milestones: relationshipMilestoneRows.map((milestone) => {
              const dueDate = milestone.dueDate.toISOString().slice(0, 10);
              return {
                ...milestone,
                attention: relationshipAttention({ dueDate, status: milestone.status, today: phoenixDate(new Date()) }),
                dueDate,
              };
            }),
          }
        : null,
      research: researchNote
        ? { body: researchNote.body, quality: qualityNote?.body ?? null }
        : null,
      timeline: timelineFromRows({ eventRows, touchRows }),
    };
  } catch (error) {
    return {
      brief: null,
      draft: null,
      icpEvaluation: null,
      inbound: null,
      lead: null,
      notes: [],
      research: null,
      relationship: null,
      timeline: [],
      unavailableReason:
        error instanceof Error ? error.message : "Lead detail data is unavailable.",
    };
  }
}
