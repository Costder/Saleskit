import { reviveDate } from "./cadence";
import { shouldQualifyLead } from "./qualification";
import type { LeadPipelineState, LeadStage, PipelineEvent } from "./types";

type BaseAction = {
  at: string;
};

export type TransitionAction =
  | (BaseAction & { type: "score_completed" })
  | (BaseAction & { type: "draft_approved"; today: string })
  | (BaseAction & { type: "reply_detected" })
  | (BaseAction & { type: "user_marked_meeting_booked" })
  | (BaseAction & { type: "calendar_language_detected" })
  | (BaseAction & { type: "close_lost"; today: string })
  | (BaseAction & { type: "revive_due"; today: string });

type TransitionResult = {
  lead: LeadPipelineState;
  event: PipelineEvent;
};

function stageChangeEvent({
  leadId,
  from,
  to,
  at,
  reason,
}: {
  leadId: string;
  from: LeadStage;
  to: LeadStage;
  at: string;
  reason: TransitionAction["type"];
}): PipelineEvent {
  return {
    leadId,
    type: "stage_change",
    occurredAt: at,
    metadata: { from, to, reason },
  };
}

function withStage(
  lead: LeadPipelineState,
  to: LeadStage,
  action: TransitionAction,
  patch: Partial<LeadPipelineState> = {},
): TransitionResult {
  return {
    lead: {
      ...lead,
      ...patch,
      stage: to,
    },
    event: stageChangeEvent({
      leadId: lead.id,
      from: lead.stage,
      to,
      at: action.at,
      reason: action.type,
    }),
  };
}

function illegal(action: TransitionAction, lead: LeadPipelineState): never {
  throw new Error(`Illegal transition: ${action.type} from ${lead.stage}`);
}

export function transitionLead(
  lead: LeadPipelineState,
  action: TransitionAction,
): TransitionResult {
  switch (action.type) {
    case "score_completed": {
      if (lead.stage !== "prospect") {
        return illegal(action, lead);
      }

      return shouldQualifyLead({
        score: lead.score,
        qualification: lead.qualification,
      })
        ? withStage(lead, "qualified", action)
        : withStage(lead, "nurture", action);
    }

    case "draft_approved": {
      if (lead.stage !== "qualified") {
        return illegal(action, lead);
      }

      return withStage(lead, "in_sequence", action, {
        nextTouchDate: action.today,
        sequenceStep: 1,
      });
    }

    case "reply_detected": {
      if (lead.stage !== "in_sequence") {
        return illegal(action, lead);
      }

      return withStage(lead, "replied", action);
    }

    case "calendar_language_detected": {
      if (lead.stage !== "replied") {
        return illegal(action, lead);
      }

      return {
        lead,
        event: {
          leadId: lead.id,
          type: "call_booked",
          occurredAt: action.at,
          metadata: {
            flaggedOnly: true,
            reason: action.type,
          },
        },
      };
    }

    case "user_marked_meeting_booked": {
      if (lead.stage !== "replied") {
        return illegal(action, lead);
      }

      return withStage(lead, "meeting_booked", action);
    }

    case "close_lost": {
      if (lead.stage === "closed_lost" || lead.stage === "closed_won") {
        return illegal(action, lead);
      }

      return withStage(lead, "closed_lost", action, {
        reviveAt: reviveDate(action.today),
      });
    }

    case "revive_due": {
      if (
        lead.stage !== "closed_lost" ||
        lead.reviveAt === null ||
        lead.reviveAt > action.today ||
        lead.reviveCount >= 1
      ) {
        return illegal(action, lead);
      }

      return withStage(lead, "prospect", action, {
        nextTouchDate: null,
        reviveAt: null,
        reviveCount: lead.reviveCount + 1,
        score: null,
        qualification: {
          pain: { value: false, note: "re-score required after revival" },
          buyer: { value: false, note: "re-score required after revival" },
          fit: { value: false, note: "re-score required after revival" },
          timing: { value: false, note: "re-score required after revival" },
        },
        sequenceStep: 0,
      });
    }
  }
}
