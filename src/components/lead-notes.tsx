"use client";

import { useActionState } from "react";
import { initialDraftActionState } from "@/app/leads/action-state";
import { addLeadNoteAction } from "@/app/leads/actions";

export function LeadNotes({ leadId }: { leadId: string }) {
  const [state, formAction, pending] = useActionState(
    addLeadNoteAction,
    initialDraftActionState,
  );

  return (
    <form action={formAction} className="mt-3">
      <input name="leadId" type="hidden" value={leadId} />
      <textarea
        aria-label="Add note"
        name="body"
        placeholder="Add note"
        rows={4}
        className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-subtle)] p-3 text-[14px]"
      />
      <div className="mt-2 flex items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="min-h-11 rounded-[var(--radius-control)] border border-[var(--border)] px-3 text-[14px] font-medium text-[var(--text-secondary)] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pending ? "Adding..." : "Add note"}
        </button>
        {state.status !== "idle" && state.message ? (
          <p
            aria-live="polite"
            className={`text-[12px] ${
              state.status === "error" ? "text-[var(--danger)]" : "text-[var(--success)]"
            }`}
          >
            {state.message}
          </p>
        ) : null}
      </div>
    </form>
  );
}
