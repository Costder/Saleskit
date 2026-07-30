"use client";

import { Copy, Send, Trash2 } from "lucide-react";
import { useActionState, useState } from "react";
import { initialDraftActionState } from "@/app/leads/action-state";
import {
  discardDraftAction,
  markDraftSentAction,
} from "@/app/leads/actions";

export type DraftReview = {
  body: string;
  id: string;
  makerModel: string;
  reworkCount: number;
  reviewerVerdict: string;
  subject: string;
};

function CopyButton({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }

  return (
    <button
      type="button"
      onClick={copy}
      className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border)] px-3 text-[14px] font-medium text-[var(--text-secondary)]"
    >
      <Copy size={16} strokeWidth={1.75} />
      {copied ? "Copied" : label}
    </button>
  );
}

export function DraftReviewCard({ draft }: { draft: DraftReview }) {
  const [body, setBody] = useState(draft.body);
  const [subject, setSubject] = useState(draft.subject);
  const [sendState, sendAction, sending] = useActionState(
    markDraftSentAction,
    initialDraftActionState,
  );
  const [discardState, discardAction, discarding] = useActionState(
    discardDraftAction,
    initialDraftActionState,
  );
  const state = sendState.status === "idle" ? discardState : sendState;

  return (
    <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5">
      <form>
        <input name="draftId" type="hidden" value={draft.id} />
        <label className="block text-[12px] font-medium text-[var(--text-muted)]">
          Subject
        </label>
        <input
          name="subject"
          onChange={(event) => setSubject(event.target.value)}
          value={subject}
          className="mt-2 min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-subtle)] px-3 text-[14px] font-semibold text-[var(--text-primary)]"
        />
        <label className="mt-4 block text-[12px] font-medium text-[var(--text-muted)]">
          Body
        </label>
        <textarea
          name="body"
          onChange={(event) => setBody(event.target.value)}
          rows={7}
          value={body}
          className="mt-2 w-full resize-y rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-subtle)] p-3 text-[14px] leading-6 text-[var(--text-primary)]"
        />
        <div className="mt-4 flex flex-wrap gap-2">
          <CopyButton label="Copy subject" value={subject} />
          <CopyButton label="Copy body" value={body} />
          <button
            type="submit"
            formAction={sendAction}
            disabled={sending || discarding}
            className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] bg-[var(--accent)] px-3 text-[14px] font-medium text-[var(--bg-surface)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Send size={16} strokeWidth={1.75} />
            {sending ? "Logging..." : "Mark sent"}
          </button>
          <button
            type="submit"
            formAction={discardAction}
            disabled={sending || discarding}
            className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] px-3 text-[14px] font-medium text-[var(--danger)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Trash2 size={16} strokeWidth={1.75} />
            {discarding ? "Discarding..." : "Discard"}
          </button>
        </div>
      </form>
      {state.status !== "idle" && state.message ? (
        <p
          aria-live="polite"
          className={`mt-3 text-[12px] ${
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
      <details className="mt-4 rounded-[var(--radius-control)] bg-[var(--bg-subtle)] p-3 text-[12px] text-[var(--text-secondary)]">
        <summary className="cursor-pointer font-medium text-[var(--text-primary)]">
          How was this made?
        </summary>
        <p className="mt-2">
          Maker: {draft.makerModel}. Reviewer verdict: {draft.reviewerVerdict}.
          Reworks: {draft.reworkCount}.
        </p>
      </details>
    </section>
  );
}
