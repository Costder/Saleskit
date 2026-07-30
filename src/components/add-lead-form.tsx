"use client";

import { useActionState } from "react";
import { X } from "lucide-react";
import { initialDraftActionState } from "@/app/leads/action-state";
import { createManualLeadAction } from "@/app/leads/actions";

export function AddLeadForm({ onClose }: { onClose: () => void }) {
  const [state, formAction, pending] = useActionState(
    createManualLeadAction,
    initialDraftActionState,
  );

  return (
    <section
      aria-label="Add manual lead"
      className="mb-4 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-subtle)] p-3"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[14px] font-semibold">Add lead</h2>
        <button
          aria-label="Close add lead form"
          onClick={onClose}
          type="button"
          className="flex size-11 items-center justify-center rounded-[var(--radius-control)] text-[var(--text-secondary)]"
        >
          <X size={20} strokeWidth={1.75} />
        </button>
      </div>
      <form action={formAction} className="mt-3 grid gap-3 md:grid-cols-2">
        <label className="block">
          <span className="text-[12px] font-medium text-[var(--text-muted)]">Company</span>
          <input
            name="company"
            required
            className="mt-1 min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-[14px]"
          />
        </label>
        <label className="block">
          <span className="text-[12px] font-medium text-[var(--text-muted)]">Role title</span>
          <input
            name="roleTitle"
            required
            className="mt-1 min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-[14px]"
          />
        </label>
        <label className="block">
          <span className="text-[12px] font-medium text-[var(--text-muted)]">Contact name</span>
          <input
            name="contactName"
            className="mt-1 min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-[14px]"
          />
        </label>
        <label className="block">
          <span className="text-[12px] font-medium text-[var(--text-muted)]">Contact role</span>
          <input
            name="contactRole"
            className="mt-1 min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-[14px]"
          />
        </label>
        <label className="block">
          <span className="text-[12px] font-medium text-[var(--text-muted)]">Role track</span>
          <select
            defaultValue="other"
            name="roleTrack"
            className="mt-1 min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-[14px]"
          >
            <option value="fde">Forward deployed</option>
            <option value="sales_eng">Sales engineering</option>
            <option value="swe">Software engineering</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label className="block">
          <span className="text-[12px] font-medium text-[var(--text-muted)]">Source reference</span>
          <input
            name="sourceRef"
            placeholder="Defaults to source URL"
            className="mt-1 min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-[14px]"
          />
        </label>
        <label className="block md:col-span-2">
          <span className="text-[12px] font-medium text-[var(--text-muted)]">Source URL</span>
          <input
            name="sourceUrl"
            required
            type="url"
            className="mt-1 min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-[14px]"
          />
        </label>
        <div className="flex flex-wrap items-center gap-3 md:col-span-2">
          <button
            type="submit"
            disabled={pending}
            className="min-h-11 rounded-[var(--radius-control)] bg-[var(--accent)] px-3 text-[14px] font-medium text-[var(--bg-surface)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {pending ? "Adding..." : "Add lead"}
          </button>
          {state.status !== "idle" && state.message ? (
            <p
              aria-live="polite"
              className={`text-[12px] ${
                state.status === "error"
                  ? "text-[var(--danger)]"
                  : state.status === "warning"
                    ? "text-[var(--warning)]"
                    : "text-[var(--success)]"
              }`}
            >
              {state.message}
            </p>
          ) : null}
        </div>
      </form>
    </section>
  );
}
