"use client";

import { useActionState, useState } from "react";
import { initialDraftActionState } from "@/app/leads/action-state";
import { moveLeadStageAction } from "@/app/leads/actions";
import { leadStages, type LeadStage } from "@/lib/types";
import { stageDisplay } from "@/lib/stages";

export function LeadStageControl({
  leadId,
  stage,
}: {
  leadId: string;
  stage: LeadStage;
}) {
  const [selectedStage, setSelectedStage] = useState(stage);
  const [state, formAction, pending] = useActionState(
    moveLeadStageAction,
    initialDraftActionState,
  );

  return (
    <form action={formAction} className="flex flex-wrap gap-2">
      <input name="leadId" type="hidden" value={leadId} />
      <select
        aria-label="Lead stage"
        name="stage"
        onChange={(event) => setSelectedStage(event.target.value as LeadStage)}
        value={selectedStage}
        className="min-h-11 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--text-secondary)]"
      >
        {leadStages
          .filter((stageOption) => stageOption !== "in_sequence" || stage === "in_sequence")
          .map((stageOption) => (
          <option key={stageOption} value={stageOption}>
            {stageDisplay[stageOption].label}
          </option>
          ))}
      </select>
      <button
        type="submit"
        disabled={pending || selectedStage === stage}
        className="min-h-11 rounded-[var(--radius-control)] border border-[var(--border)] px-3 text-[14px] font-medium text-[var(--text-secondary)] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending ? "Updating..." : "Update stage"}
      </button>
      {state.status !== "idle" && state.message ? (
        <p
          aria-live="polite"
          className={`self-center text-[12px] ${
            state.status === "error" ? "text-[var(--danger)]" : "text-[var(--success)]"
          }`}
        >
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
