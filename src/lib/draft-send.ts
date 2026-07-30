import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { getDb } from "@/db/client";
import { drafts, events, leads, settings, touches } from "@/db/schema";
import { nextSequenceDate } from "./cadence";
import { phoenixDate } from "./daily-digest";
import { transitionLead } from "./pipeline";
import type { LeadPipelineState, Qualification } from "./types";

type Db = ReturnType<typeof getDb>;

const defaultSequenceOffsets = [0, 3, 8, 18] as const;

const draftSendInputSchema = z.object({
  body: z.string().trim().min(1).max(2_000),
  draftId: z.string().uuid(),
  subject: z.string().trim().min(1).max(160),
});

export type DraftSendInput = z.infer<typeof draftSendInputSchema>;

export function parseDraftSendInput(rawInput: unknown): DraftSendInput {
  return draftSendInputSchema.parse(rawInput);
}

type SendableLead = {
  id: string;
  nextTouchDate: Date | null;
  qualification: Qualification | null;
  reviveAt: Date | null;
  reviveCount: number;
  score: number | null;
  sequenceStep: number;
  stage: LeadPipelineState["stage"];
};

type SendableDraft = {
  channel: "email" | "x_dm" | "x_comment" | "linkedin" | "portal_application" | "call" | "other";
  id: string;
  leadId: string;
  sequenceStep: number;
  status: "pending_review" | "approved" | "discarded" | "sent";
};

type SequenceSettings = {
  dailySendCap: number;
  sequenceDayOffsets: {
    step1: number;
    step2: number;
    step3: number;
    step4: number;
  };
};

export type SentDraftPlan = {
  event: ReturnType<typeof transitionLead>["event"] | null;
  lead: {
    nextTouchDate: string | null;
    reviveAt: string | null;
    sequenceStep: number;
    stage: LeadPipelineState["stage"];
  };
};

function dateOnly(value: Date | null): string | null {
  return value?.toISOString().slice(0, 10) ?? null;
}

function dateFromDateOnly(value: string | null): Date | null {
  return value ? new Date(`${value}T00:00:00.000Z`) : null;
}

function pipelineStateFromLead(lead: SendableLead): LeadPipelineState {
  const qualification: Qualification = lead.qualification ?? {
    pain: { value: false, note: "not evaluated" },
    buyer: { value: false, note: "not evaluated" },
    fit: { value: false, note: "not evaluated" },
    timing: { value: false, note: "not evaluated" },
  };

  return {
    id: lead.id,
    nextTouchDate: dateOnly(lead.nextTouchDate),
    qualification,
    reviveAt: dateOnly(lead.reviveAt),
    reviveCount: lead.reviveCount,
    score: lead.score,
    sequenceStep: lead.sequenceStep,
    stage: lead.stage,
  };
}

function offsetsFromSettings(settingsRow: SequenceSettings | null): readonly number[] {
  if (!settingsRow) {
    return defaultSequenceOffsets;
  }

  const { step1, step2, step3, step4 } = settingsRow.sequenceDayOffsets;
  return [step1, step2, step3, step4];
}

export function buildSentDraftPlan({
  draft,
  lead,
  now,
  offsets,
}: {
  draft: Pick<SendableDraft, "sequenceStep">;
  lead: SendableLead;
  now: Date;
  offsets: readonly number[];
}): SentDraftPlan {
  const today = phoenixDate(now);
  const at = now.toISOString();

  if (![1, 2, 3, 4].includes(draft.sequenceStep)) {
    throw new Error("Draft sequence step must be between 1 and 4");
  }

  if (draft.sequenceStep === 1) {
    if (lead.stage !== "qualified") {
      throw new Error("The first sequence touch requires a qualified lead");
    }

    const transition = transitionLead(pipelineStateFromLead(lead), {
      type: "draft_approved",
      at,
      today,
    });

    return {
      event: transition.event,
      lead: {
        stage: transition.lead.stage,
        sequenceStep: 1,
        nextTouchDate: nextSequenceDate({
          currentStep: 1,
          fromDate: today,
          offsets,
        }),
        reviveAt: null,
      },
    };
  }

  if (
    lead.stage !== "in_sequence" ||
    lead.sequenceStep !== draft.sequenceStep - 1
  ) {
    throw new Error("Draft is not the next eligible sequence touch for this lead");
  }

  if (draft.sequenceStep === 4) {
    const transition = transitionLead(pipelineStateFromLead(lead), {
      type: "close_lost",
      at,
      today,
    });

    return {
      event: transition.event,
      lead: {
        stage: transition.lead.stage,
        sequenceStep: 4,
        nextTouchDate: null,
        reviveAt: transition.lead.reviveAt,
      },
    };
  }

  return {
    event: null,
    lead: {
      stage: lead.stage,
      sequenceStep: draft.sequenceStep,
      nextTouchDate: nextSequenceDate({
        currentStep: draft.sequenceStep,
        fromDate: today,
        offsets,
      }),
      reviveAt: dateOnly(lead.reviveAt),
    },
  };
}

type TransactionCapableDb = {
  transaction?: <T>(work: (tx: Db) => Promise<T>) => Promise<T>;
};

async function runInTransaction<T>(db: Db, work: (tx: Db) => Promise<T>): Promise<T> {
  const transactionDb = db as unknown as TransactionCapableDb;
  return transactionDb.transaction ? transactionDb.transaction(work) : work(db);
}

export type MarkDraftSentResult = {
  alreadySent: boolean;
  dailyCapWarning: string | null;
  leadId: string;
};

export async function markDraftSent(
  db: Db,
  rawInput: DraftSendInput,
  now = new Date(),
): Promise<MarkDraftSentResult> {
  const input = parseDraftSendInput(rawInput);

  return runInTransaction(db, async (tx) => {
    const [draft] = await tx
      .select({
        channel: drafts.channel,
        id: drafts.id,
        leadId: drafts.leadId,
        sequenceStep: drafts.sequenceStep,
        status: drafts.status,
      })
      .from(drafts)
      .where(eq(drafts.id, input.draftId))
      .limit(1);

    if (!draft) {
      throw new Error("Draft not found");
    }

    if (draft.status === "sent") {
      return {
        alreadySent: true,
        dailyCapWarning: null,
        leadId: draft.leadId,
      };
    }

    if (draft.status === "discarded") {
      throw new Error("Discarded drafts cannot be sent");
    }

    const [lead] = await tx
      .select({
        id: leads.id,
        nextTouchDate: leads.nextTouchDate,
        qualification: leads.qualification,
        reviveAt: leads.reviveAt,
        reviveCount: leads.reviveCount,
        score: leads.score,
        sequenceStep: leads.sequenceStep,
        stage: leads.stage,
        stageChangedAt: leads.stageChangedAt,
      })
      .from(leads)
      .where(eq(leads.id, draft.leadId))
      .limit(1);

    if (!lead) {
      throw new Error("Lead not found for draft");
    }

    const [settingsRow] = await tx
      .select({
        dailySendCap: settings.dailySendCap,
        sequenceDayOffsets: settings.sequenceDayOffsets,
      })
      .from(settings)
      .limit(1);

    const plan = buildSentDraftPlan({
      draft,
      lead,
      now,
      offsets: offsetsFromSettings(settingsRow ?? null),
    });

    const claimed = await tx
      .update(drafts)
      .set({
        body: input.body,
        status: "sent",
        subject: input.subject,
        updatedAt: now,
      })
      .where(
        and(
          eq(drafts.id, draft.id),
          inArray(drafts.status, ["pending_review", "approved"]),
        ),
      )
      .returning({ id: drafts.id });

    if (claimed.length !== 1) {
      const [currentDraft] = await tx
        .select({ status: drafts.status })
        .from(drafts)
        .where(eq(drafts.id, draft.id))
        .limit(1);

      if (currentDraft?.status === "sent") {
        return {
          alreadySent: true,
          dailyCapWarning: null,
          leadId: draft.leadId,
        };
      }

      throw new Error("Draft changed before it could be marked sent");
    }

    await tx.insert(touches).values({
      bodyFinal: input.body,
      channel: draft.channel,
      direction: "outbound",
      leadId: draft.leadId,
      sentAt: now,
      subject: input.subject,
      templateKey: `sequence-step-${draft.sequenceStep}`,
    });

    const leadUpdated = await tx
      .update(leads)
      .set({
        nextTouchDate: dateFromDateOnly(plan.lead.nextTouchDate),
        reviveAt: dateFromDateOnly(plan.lead.reviveAt),
        sequenceStep: plan.lead.sequenceStep,
        stage: plan.lead.stage,
        stageChangedAt: plan.event ? now : lead.stageChangedAt,
        updatedAt: now,
      })
      .where(
        and(
          eq(leads.id, lead.id),
          eq(leads.stage, lead.stage),
          eq(leads.sequenceStep, lead.sequenceStep),
        ),
      )
      .returning({ id: leads.id });

    if (leadUpdated.length !== 1) {
      throw new Error("Lead changed before the sent touch could advance cadence");
    }

    if (plan.event) {
      await tx.insert(events).values({
        leadId: plan.event.leadId,
        metadata: plan.event.metadata,
        occurredAt: new Date(plan.event.occurredAt),
        type: plan.event.type,
      });
    }

    const sentTouches = await tx
      .select({ direction: touches.direction, sentAt: touches.sentAt })
      .from(touches)
      .where(eq(touches.direction, "outbound"));
    const dailySendCap = settingsRow?.dailySendCap ?? 8;
    const sentToday = sentTouches.filter(
      (touch) => phoenixDate(touch.sentAt) === phoenixDate(now),
    ).length;

    return {
      alreadySent: false,
      dailyCapWarning:
        sentToday > dailySendCap
          ? `Daily cap is ${dailySendCap}; ${sentToday} sends are now logged today.`
          : null,
      leadId: draft.leadId,
    };
  });
}

export async function discardDraft(
  db: Db,
  draftId: string,
  now = new Date(),
): Promise<{ alreadyDiscarded: boolean; leadId: string }> {
  const parsedDraftId = z.string().uuid().parse(draftId);

  return runInTransaction(db, async (tx) => {
    const [draft] = await tx
      .select({ id: drafts.id, leadId: drafts.leadId, status: drafts.status })
      .from(drafts)
      .where(eq(drafts.id, parsedDraftId))
      .limit(1);

    if (!draft) {
      throw new Error("Draft not found");
    }

    if (draft.status === "discarded") {
      return { alreadyDiscarded: true, leadId: draft.leadId };
    }

    if (draft.status === "sent") {
      throw new Error("Sent drafts cannot be discarded");
    }

    const discarded = await tx
      .update(drafts)
      .set({ status: "discarded", updatedAt: now })
      .where(
        and(
          eq(drafts.id, draft.id),
          inArray(drafts.status, ["pending_review", "approved"]),
        ),
      )
      .returning({ id: drafts.id });

    if (discarded.length !== 1) {
      throw new Error("Draft changed before it could be discarded");
    }

    return { alreadyDiscarded: false, leadId: draft.leadId };
  });
}
