"use server";

import { currentUser } from "@clerk/nextjs/server";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db/client";
import { events, leads, notes, relationshipMilestones } from "@/db/schema";
import {
  discardDraft,
  markDraftSent,
  parseDraftSendInput,
} from "@/lib/draft-send";
import { isAllowedUserEmail, isLocalAuthBypassEnabled } from "@/lib/auth";
import {
  isRecurringRelationshipMilestone,
  nextRecurringRelationshipDueDate,
  recurringRelationshipIntervalDays,
} from "@/lib/aftercare";
import { upsertLeadCandidates } from "@/lib/lead-ingest";
import { manualStagePatch } from "@/lib/manual-stage";
import { leadStages } from "@/lib/types";
import type { DraftActionState } from "./action-state";

async function authorizeAction(): Promise<string | null> {
  if (isLocalAuthBypassEnabled()) return null;

  const user = await currentUser();
  const email = user?.primaryEmailAddress?.emailAddress;

  if (!user) {
    return "Sign in is required to update a draft.";
  }

  if (
    !isAllowedUserEmail({
      email,
      allowedEmail: process.env.ALLOWED_USER_EMAIL,
    })
  ) {
    return "This account is not allowed to update JobPilot.";
  }

  return null;
}

function errorState(error: unknown): DraftActionState {
  return {
    message: error instanceof Error ? error.message : "The draft could not be updated.",
    status: "error",
  };
}

function refreshLeadSurfaces(leadId: string): void {
  revalidatePath("/");
  revalidatePath("/aftercare");
  revalidatePath("/pipeline");
  revalidatePath(`/leads/${leadId}`);
}

type TransactionCapableDb = {
  transaction?: <T>(work: (tx: ReturnType<typeof getDb>) => Promise<T>) => Promise<T>;
};

async function runInTransaction<T>(
  work: (tx: ReturnType<typeof getDb>) => Promise<T>,
): Promise<T> {
  const db = getDb();
  const transactionDb = db as unknown as TransactionCapableDb;
  return transactionDb.transaction ? transactionDb.transaction(work) : work(db);
}

const noteInputSchema = z.object({
  body: z.string().trim().min(1).max(2_000),
  leadId: z.string().uuid(),
});

const stageInputSchema = z.object({
  leadId: z.string().uuid(),
  stage: z.enum(leadStages),
});

const relationshipMilestoneInputSchema = z.object({
  action: z.enum(["block", "complete", "reopen", "reschedule"]),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  evidence: z.string().trim().min(2).max(2_000),
  leadId: z.string().uuid(),
  milestoneId: z.string().uuid(),
});

const manualLeadInputSchema = z.object({
  company: z.string().trim().min(1).max(200),
  contactName: z.string().trim().max(200).optional(),
  contactRole: z.string().trim().max(200).optional(),
  roleTitle: z.string().trim().min(1).max(200),
  roleTrack: z.enum(["swe", "fde", "sales_eng", "other"]),
  sourceRef: z.string().trim().max(500).optional(),
  sourceUrl: z.string().trim().url().max(2_000),
});

export async function markDraftSentAction(
  _previousState: DraftActionState,
  formData: FormData,
): Promise<DraftActionState> {
  const authorizationError = await authorizeAction();

  if (authorizationError) {
    return { message: authorizationError, status: "error" };
  }

  try {
    const result = await markDraftSent(
      getDb(),
      parseDraftSendInput({
        body: formData.get("body"),
        draftId: formData.get("draftId"),
        subject: formData.get("subject"),
      }),
    );
    refreshLeadSurfaces(result.leadId);

    if (result.alreadySent) {
      return { message: "This draft was already marked sent.", status: "success" };
    }

    if (result.dailyCapWarning) {
      return { message: result.dailyCapWarning, status: "warning" };
    }

    return { message: "Sent touch logged and cadence advanced.", status: "success" };
  } catch (error) {
    return errorState(error);
  }
}

export async function discardDraftAction(
  _previousState: DraftActionState,
  formData: FormData,
): Promise<DraftActionState> {
  const authorizationError = await authorizeAction();

  if (authorizationError) {
    return { message: authorizationError, status: "error" };
  }

  try {
    const draftId = String(formData.get("draftId") ?? "");
    const result = await discardDraft(getDb(), draftId);
    refreshLeadSurfaces(result.leadId);

    return {
      message: result.alreadyDiscarded ? "This draft was already discarded." : "Draft discarded.",
      status: "success",
    };
  } catch (error) {
    return errorState(error);
  }
}

export async function addLeadNoteAction(
  _previousState: DraftActionState,
  formData: FormData,
): Promise<DraftActionState> {
  const authorizationError = await authorizeAction();

  if (authorizationError) {
    return { message: authorizationError, status: "error" };
  }

  try {
    const input = noteInputSchema.parse({
      body: formData.get("body"),
      leadId: formData.get("leadId"),
    });
    const now = new Date();

    await runInTransaction(async (tx) => {
      const [lead] = await tx
        .select({ id: leads.id })
        .from(leads)
        .where(eq(leads.id, input.leadId))
        .limit(1);

      if (!lead) {
        throw new Error("Lead not found");
      }

      await tx.insert(notes).values({
        author: "user",
        body: input.body,
        kind: "general",
        leadId: lead.id,
      });
      await tx.insert(events).values({
        leadId: lead.id,
        metadata: { source: "user" },
        occurredAt: now,
        type: "note_added",
      });
    });

    refreshLeadSurfaces(input.leadId);
    return { message: "Note added.", status: "success" };
  } catch (error) {
    return errorState(error);
  }
}

export async function updateRelationshipMilestoneAction(
  _previousState: DraftActionState,
  formData: FormData,
): Promise<DraftActionState> {
  const authorizationError = await authorizeAction();

  if (authorizationError) {
    return { message: authorizationError, status: "error" };
  }

  try {
    const input = relationshipMilestoneInputSchema.parse({
      action: formData.get("action"),
      dueDate: formData.get("dueDate") || undefined,
      evidence: formData.get("evidence"),
      leadId: formData.get("leadId"),
      milestoneId: formData.get("milestoneId"),
    });

    if ((input.action === "reopen" || input.action === "reschedule") && !input.dueDate) {
      throw new Error("Choose the next date before updating this relationship task.");
    }

    const now = new Date();
    let scheduledNextQuarterlyCheckIn = false;
    await runInTransaction(async (tx) => {
      const [milestone] = await tx
        .select({
          dayOffset: relationshipMilestones.dayOffset,
          evidenceToRecord: relationshipMilestones.evidenceToRecord,
          id: relationshipMilestones.id,
          nextAction: relationshipMilestones.nextAction,
          owner: relationshipMilestones.owner,
          planVersion: relationshipMilestones.planVersion,
          relationshipTarget: relationshipMilestones.relationshipTarget,
          sourceTaskId: relationshipMilestones.sourceTaskId,
          status: relationshipMilestones.status,
          successCriteria: relationshipMilestones.successCriteria,
          title: relationshipMilestones.title,
        })
        .from(relationshipMilestones)
        .where(
          and(
            eq(relationshipMilestones.id, input.milestoneId),
            eq(relationshipMilestones.leadId, input.leadId),
          ),
        )
        .limit(1);

      if (!milestone) {
        throw new Error("Relationship task not found.");
      }

      if (input.action === "complete" && milestone.status === "completed") {
        return;
      }

      const update =
        input.action === "complete"
          ? {
              blockedReason: null,
              completedAt: now,
              completionEvidence: input.evidence,
              status: "completed" as const,
              updatedAt: now,
            }
          : input.action === "block"
            ? {
                blockedReason: input.evidence,
                status: "blocked" as const,
                updatedAt: now,
              }
            : {
                blockedReason: null,
                dueDate: new Date(`${input.dueDate}T00:00:00.000Z`),
                status: "open" as const,
                updatedAt: now,
              };

      await tx
        .update(relationshipMilestones)
        .set(update)
        .where(eq(relationshipMilestones.id, milestone.id));

      if (input.action === "complete" && isRecurringRelationshipMilestone(milestone.dayOffset)) {
        await tx.insert(relationshipMilestones).values({
          dayOffset: milestone.dayOffset + recurringRelationshipIntervalDays,
          dueDate: new Date(`${nextRecurringRelationshipDueDate(now)}T00:00:00.000Z`),
          evidenceToRecord: milestone.evidenceToRecord,
          leadId: input.leadId,
          nextAction: milestone.nextAction,
          owner: milestone.owner,
          planVersion: milestone.planVersion,
          relationshipTarget: milestone.relationshipTarget,
          sourceTaskId: milestone.sourceTaskId,
          successCriteria: milestone.successCriteria,
          title: milestone.title,
        });
        scheduledNextQuarterlyCheckIn = true;
      }

      const actionLabel = {
        block: "Blocked relationship task",
        complete: "Completed relationship task",
        reopen: "Reopened relationship task",
        reschedule: "Moved relationship task",
      }[input.action];
      await tx.insert(notes).values({
        author: "user",
        body: `${actionLabel}: ${milestone.title}\n${input.evidence}`,
        kind: "general",
        leadId: input.leadId,
      });
      await tx.insert(events).values({
        leadId: input.leadId,
        metadata: {
          action: input.action,
          milestoneId: milestone.id,
          milestoneTitle: milestone.title,
          reason: `${input.action}_relationship_milestone`,
        },
        occurredAt: now,
        type: "relationship_milestone_updated",
      });
    });

    refreshLeadSurfaces(input.leadId);
    const message = {
      block: "Relationship task marked blocked. It will stay at the top until you reopen it.",
      complete: scheduledNextQuarterlyCheckIn
        ? "Relationship task completed, proof saved, and the next quarterly check-in scheduled."
        : "Relationship task completed and proof saved.",
      reopen: "Relationship task reopened with its new date.",
      reschedule: "Relationship task moved to its new date.",
    }[input.action];
    return { message, status: "success" };
  } catch (error) {
    return errorState(error);
  }
}

export async function moveLeadStageAction(
  _previousState: DraftActionState,
  formData: FormData,
): Promise<DraftActionState> {
  const authorizationError = await authorizeAction();

  if (authorizationError) {
    return { message: authorizationError, status: "error" };
  }

  try {
    const input = stageInputSchema.parse({
      leadId: formData.get("leadId"),
      stage: formData.get("stage"),
    });
    const now = new Date();

    await runInTransaction(async (tx) => {
      const [lead] = await tx
        .select({ id: leads.id, stage: leads.stage })
        .from(leads)
        .where(eq(leads.id, input.leadId))
        .limit(1);

      if (!lead) {
        throw new Error("Lead not found");
      }

      if (lead.stage === input.stage) {
        return;
      }

      const patch = manualStagePatch({ from: lead.stage, now, to: input.stage });
      const updated = await tx
        .update(leads)
        .set({
          nextTouchDate: patch.nextTouchDate,
          reviveAt: patch.reviveAt,
          ...(patch.sequenceStep === undefined
            ? {}
            : { sequenceStep: patch.sequenceStep }),
          stage: input.stage,
          stageChangedAt: now,
          updatedAt: now,
        })
        .where(and(eq(leads.id, lead.id), eq(leads.stage, lead.stage)))
        .returning({ id: leads.id });

      if (updated.length !== 1) {
        throw new Error("Lead changed before its stage could be updated");
      }
      await tx.insert(events).values({
        leadId: lead.id,
        metadata: { from: lead.stage, reason: "user_moved_stage", to: input.stage },
        occurredAt: now,
        type: "stage_change",
      });
    });

    refreshLeadSurfaces(input.leadId);
    return { message: "Lead stage updated.", status: "success" };
  } catch (error) {
    return errorState(error);
  }
}

export async function createManualLeadAction(
  _previousState: DraftActionState,
  formData: FormData,
): Promise<DraftActionState> {
  const authorizationError = await authorizeAction();

  if (authorizationError) {
    return { message: authorizationError, status: "error" };
  }

  try {
    const input = manualLeadInputSchema.parse({
      company: formData.get("company"),
      contactName: formData.get("contactName") || undefined,
      contactRole: formData.get("contactRole") || undefined,
      roleTitle: formData.get("roleTitle"),
      roleTrack: formData.get("roleTrack"),
      sourceRef: formData.get("sourceRef") || undefined,
      sourceUrl: formData.get("sourceUrl"),
    });
    const result = await upsertLeadCandidates(getDb(), [
      {
        company: input.company,
        contactName: input.contactName || null,
        contactRole: input.contactRole || null,
        locationType: "other",
        roleTitle: input.roleTitle,
        roleTrack: input.roleTrack,
        source: "manual",
        sourceRef: input.sourceRef || input.sourceUrl,
        sourceUrl: input.sourceUrl,
      },
    ]);

    revalidatePath("/");
    revalidatePath("/pipeline");

    return result.itemsProcessed === 1
      ? { message: "Lead added and queued for scoring.", status: "success" }
      : { message: "That manual lead already exists.", status: "warning" };
  } catch (error) {
    return errorState(error);
  }
}
