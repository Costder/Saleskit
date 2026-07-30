import { reviveDate } from "./cadence";
import { phoenixDate } from "./daily-digest";
import type { LeadStage } from "./types";

export type ManualStagePatch = {
  nextTouchDate: null;
  reviveAt: Date | null;
  sequenceStep?: number;
};

export function manualStagePatch({
  from,
  now,
  to,
}: {
  from: LeadStage;
  now: Date;
  to: LeadStage;
}): ManualStagePatch {
  if (to === "in_sequence" && from !== "in_sequence") {
    throw new Error("Log a sent step-1 draft before starting outreach");
  }

  if (to === "closed_lost") {
    return {
      nextTouchDate: null,
      reviveAt: new Date(`${reviveDate(phoenixDate(now))}T00:00:00.000Z`),
    };
  }

  if (["prospect", "qualified", "nurture"].includes(to)) {
    return {
      nextTouchDate: null,
      reviveAt: null,
      sequenceStep: 0,
    };
  }

  return {
    nextTouchDate: null,
    reviveAt: null,
  };
}
