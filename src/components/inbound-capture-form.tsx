"use client";

import { useActionState } from "react";
import { captureInboundAction, prepareInboundAction } from "@/app/inbox/actions";
import { initialDraftActionState } from "@/app/leads/action-state";

function ActionMessage({
  message,
  status,
}: {
  message: string | null;
  status: "error" | "idle" | "success" | "warning";
}) {
  if (status === "idle" || !message) return null;
  const tone = status === "error" ? "text-[var(--danger)]" : status === "warning" ? "text-[var(--warning)]" : "text-[var(--success)]";
  return <p aria-live="polite" className={`mt-2 text-[13px] ${tone}`}>{message}</p>;
}

export function InboundCaptureForm({ queued }: { queued: number }) {
  const [captureState, captureAction, capturePending] = useActionState(
    captureInboundAction,
    initialDraftActionState,
  );
  const [prepareState, prepareAction, preparePending] = useActionState(
    prepareInboundAction,
    initialDraftActionState,
  );

  return (
    <div className="space-y-4">
      <form action={captureAction} className="grid gap-3 md:grid-cols-2">
        <label className="block">
          <span className="text-[12px] font-medium text-[var(--text-muted)]">Company</span>
          <input name="company" required className="mt-1 min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-[14px]" />
        </label>
        <label className="block">
          <span className="text-[12px] font-medium text-[var(--text-muted)]">Role or offer</span>
          <input name="roleTitle" required placeholder="Example: Forward deployed engineer" className="mt-1 min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-[14px]" />
        </label>
        <label className="block">
          <span className="text-[12px] font-medium text-[var(--text-muted)]">From</span>
          <input name="senderName" placeholder="Person who wrote to you" className="mt-1 min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-[14px]" />
        </label>
        <label className="block">
          <span className="text-[12px] font-medium text-[var(--text-muted)]">Their email</span>
          <input name="contactEmail" type="email" className="mt-1 min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-[14px]" />
        </label>
        <label className="block">
          <span className="text-[12px] font-medium text-[var(--text-muted)]">Where it came from</span>
          <select name="channel" defaultValue="email" className="mt-1 min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-[14px]">
            <option value="email">Email</option>
            <option value="linkedin">LinkedIn</option>
            <option value="x_dm">X message</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label className="block">
          <span className="text-[12px] font-medium text-[var(--text-muted)]">Message subject</span>
          <input name="subject" required className="mt-1 min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-[14px]" />
        </label>
        <label className="block md:col-span-2">
          <span className="text-[12px] font-medium text-[var(--text-muted)]">Paste the message</span>
          <textarea name="body" required rows={7} className="mt-1 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] p-3 text-[14px] leading-6" />
        </label>
        <div className="md:col-span-2">
          <button type="submit" disabled={capturePending} className="min-h-11 rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-[14px] font-medium text-[var(--bg-surface)] disabled:cursor-not-allowed disabled:opacity-60">
            {capturePending ? "Saving..." : "Save incoming message"}
          </button>
          <ActionMessage message={captureState.message} status={captureState.status} />
        </div>
      </form>
      <div className="border-t border-[var(--border)] pt-4">
        <h3 className="text-[16px] font-semibold">2. Prepare the plan</h3>
        <p className="mb-2 mt-1 text-[13px] text-[var(--text-secondary)]">
          Next, prepare one saved message. JobPilot will not send anything for you.
        </p>
        <form action={prepareAction}>
          <button type="submit" disabled={preparePending || queued === 0} className="min-h-11 rounded-[var(--radius-control)] border border-[var(--border)] px-4 text-[14px] font-medium text-[var(--text-secondary)] disabled:cursor-not-allowed disabled:opacity-60">
            {preparePending ? "Preparing..." : "Prepare next message"}
          </button>
        </form>
        <ActionMessage message={prepareState.message} status={prepareState.status} />
      </div>
    </div>
  );
}
