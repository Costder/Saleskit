"use client";

import { AlertTriangle, Check, Clock3, RotateCcw } from "lucide-react";
import { useActionState } from "react";
import { initialDraftActionState } from "@/app/leads/action-state";
import { updateRelationshipMilestoneAction } from "@/app/leads/actions";
import type { LeadDetailSnapshot } from "@/lib/lead-detail-data";

type RelationshipMilestone = NonNullable<LeadDetailSnapshot["relationship"]>["milestones"][number];

function attentionLabel(attention: RelationshipMilestone["attention"]): string {
  if (attention === "overdue") return "Overdue";
  if (attention === "due_today") return "Due today";
  if (attention === "blocked") return "Needs help";
  if (attention === "completed") return "Done";
  return "Coming up";
}

function attentionClass(attention: RelationshipMilestone["attention"]): string {
  if (attention === "overdue" || attention === "blocked") return "bg-[var(--danger-soft)] text-[var(--danger)]";
  if (attention === "due_today") return "bg-[var(--warning-soft)] text-[var(--warning)]";
  if (attention === "completed") return "bg-[var(--success-soft)] text-[var(--success)]";
  return "bg-[var(--accent-soft)] text-[var(--accent)]";
}

function dateLabel(value: string): string {
  return new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
    year: "numeric",
  }).format(new Date(`${value}T12:00:00.000Z`));
}

function MilestoneRow({ leadId, milestone }: { leadId: string; milestone: RelationshipMilestone }) {
  const [state, formAction, pending] = useActionState(
    updateRelationshipMilestoneAction,
    initialDraftActionState,
  );
  const active = milestone.attention !== "completed";

  return (
    <li className="border-t border-[var(--border)] py-4 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[15px] font-semibold">{milestone.title}</h3>
            <span className={`rounded-[var(--radius-chip)] px-2 py-1 text-[12px] font-semibold ${attentionClass(milestone.attention)}`}>
              {attentionLabel(milestone.attention)}
            </span>
          </div>
          <p className="mt-2 text-[14px] leading-6 text-[var(--text-secondary)]">
            <span className="font-medium text-[var(--text-primary)]">Do this: </span>
            {milestone.nextAction}
          </p>
        </div>
        <p className="shrink-0 text-[13px] font-medium text-[var(--text-muted)]">Due {dateLabel(milestone.dueDate)}</p>
      </div>

      <dl className="mt-3 grid gap-3 text-[13px] leading-5 md:grid-cols-3">
        <div>
          <dt className="font-semibold text-[var(--text-primary)]">Done looks like</dt>
          <dd className="mt-1 text-[var(--text-secondary)]">{milestone.successCriteria}</dd>
        </div>
        <div>
          <dt className="font-semibold text-[var(--text-primary)]">Save this proof</dt>
          <dd className="mt-1 text-[var(--text-secondary)]">{milestone.evidenceToRecord}</dd>
        </div>
        <div>
          <dt className="font-semibold text-[var(--text-primary)]">Owner</dt>
          <dd className="mt-1 text-[var(--text-secondary)]">{milestone.owner}</dd>
        </div>
      </dl>

      {milestone.blockedReason ? (
        <p className="mt-3 border-l-2 border-[var(--danger)] pl-3 text-[13px] leading-5 text-[var(--danger)]">
          Blocked because: {milestone.blockedReason}
        </p>
      ) : null}
      {milestone.completionEvidence ? (
        <p className="mt-3 border-l-2 border-[var(--success)] pl-3 text-[13px] leading-5 text-[var(--success)]">
          Saved proof: {milestone.completionEvidence}
        </p>
      ) : null}

      {active ? (
        <details className="mt-4 border-t border-[var(--border)] pt-3">
          <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-[14px] font-medium text-[var(--accent)]">
            <Clock3 size={17} strokeWidth={1.75} />
            Update this relationship task
          </summary>
          {milestone.attention === "blocked" ? (
            <form action={formAction} className="mt-3 grid gap-3 md:grid-cols-[minmax(0,1fr)_160px]">
              <input name="leadId" type="hidden" value={leadId} />
              <input name="milestoneId" type="hidden" value={milestone.id} />
              <input name="action" type="hidden" value="reopen" />
              <label className="block">
                <span className="text-[12px] font-medium text-[var(--text-muted)]">What changed?</span>
                <input name="evidence" required minLength={2} className="mt-1 min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-[14px]" />
              </label>
              <label className="block">
                <span className="text-[12px] font-medium text-[var(--text-muted)]">New date</span>
                <input name="dueDate" required type="date" defaultValue={milestone.dueDate} className="mt-1 min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-[14px]" />
              </label>
              <button type="submit" disabled={pending} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[var(--radius-control)] border border-[var(--border)] px-3 text-[14px] font-medium text-[var(--text-secondary)] disabled:cursor-not-allowed disabled:opacity-60">
                <RotateCcw size={17} strokeWidth={1.75} />
                {pending ? "Saving..." : "Reopen task"}
              </button>
            </form>
          ) : (
            <div className="mt-3 grid gap-4 lg:grid-cols-2">
              <form action={formAction} className="grid gap-3">
                <input name="leadId" type="hidden" value={leadId} />
                <input name="milestoneId" type="hidden" value={milestone.id} />
                <input name="action" type="hidden" value="complete" />
                <label className="block">
                  <span className="text-[12px] font-medium text-[var(--text-muted)]">What happened?</span>
                  <textarea name="evidence" required minLength={2} rows={3} placeholder="Short factual proof of what you did or learned" className="mt-1 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] p-3 text-[14px]" />
                </label>
                <button type="submit" disabled={pending} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[var(--accent)] px-3 text-[14px] font-medium text-[var(--bg-surface)] disabled:cursor-not-allowed disabled:opacity-60">
                  <Check size={17} strokeWidth={1.75} />
                  {pending ? "Saving..." : "Mark done with proof"}
                </button>
              </form>
              <div className="space-y-3 border-l border-[var(--border)] pl-0 lg:pl-4">
                <form action={formAction} className="grid gap-2">
                  <input name="leadId" type="hidden" value={leadId} />
                  <input name="milestoneId" type="hidden" value={milestone.id} />
                  <input name="action" type="hidden" value="reschedule" />
                  <label className="block">
                    <span className="text-[12px] font-medium text-[var(--text-muted)]">Move it to</span>
                    <input name="dueDate" required type="date" defaultValue={milestone.dueDate} className="mt-1 min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-[14px]" />
                  </label>
                  <input name="evidence" required minLength={2} placeholder="Why this new date?" className="min-h-11 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-[14px]" />
                  <button type="submit" disabled={pending} className="min-h-11 rounded-[var(--radius-control)] border border-[var(--border)] px-3 text-[14px] font-medium text-[var(--text-secondary)] disabled:cursor-not-allowed disabled:opacity-60">
                    Move date
                  </button>
                </form>
                <form action={formAction} className="grid gap-2">
                  <input name="leadId" type="hidden" value={leadId} />
                  <input name="milestoneId" type="hidden" value={milestone.id} />
                  <input name="action" type="hidden" value="block" />
                  <input name="evidence" required minLength={2} placeholder="What is blocking this?" className="min-h-11 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-[14px]" />
                  <button type="submit" disabled={pending} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[var(--radius-control)] px-3 text-[14px] font-medium text-[var(--danger)] disabled:cursor-not-allowed disabled:opacity-60">
                    <AlertTriangle size={17} strokeWidth={1.75} />
                    Mark blocked
                  </button>
                </form>
              </div>
            </div>
          )}
          {state.status !== "idle" && state.message ? (
            <p aria-live="polite" className={`mt-3 text-[13px] ${state.status === "error" ? "text-[var(--danger)]" : "text-[var(--success)]"}`}>
              {state.message}
            </p>
          ) : null}
        </details>
      ) : null}
    </li>
  );
}

export function RelationshipMilestoneList({
  leadId,
  milestones,
}: {
  leadId: string;
  milestones: RelationshipMilestone[];
}) {
  return (
    <ol className="mt-4">
      {milestones.map((milestone) => (
        <MilestoneRow key={milestone.id} leadId={leadId} milestone={milestone} />
      ))}
    </ol>
  );
}
