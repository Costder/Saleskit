import Link from "next/link";
import { connection } from "next/server";
import { AppShell } from "@/components/app-shell";
import { InboundCaptureForm } from "@/components/inbound-capture-form";
import { getInboxSnapshot, workspaceDate } from "@/lib/workspace-data";

const statusLabel = {
  accepted: "Accepted",
  declined: "Closed",
  new: "Waiting to prepare",
  ready: "Ready to review",
  waiting: "Needs attention",
} as const;

const kindLabel = {
  client_inquiry: "Client inquiry",
  interview_request: "Interview request",
  offer: "Offer",
  other: "Incoming message",
  recruiter_intro: "Recruiter introduction",
  referral: "Referral",
} as const;

export default async function InboxPage() {
  await connection();
  const snapshot = await getInboxSnapshot();

  return (
    <AppShell active="inbox">
      <section className="border-y border-[var(--border)] py-4" data-demo-focus="inbound-opportunity">
        <header className="mb-4">
          <h2 className="text-[18px] font-semibold">1. Save their message</h2>
          <p className="mt-1 text-[14px] text-[var(--text-secondary)]">Copy the message into the boxes below. Then JobPilot will prepare the next step.</p>
        </header>
        {snapshot.unavailableReason ? <p className="mb-4 text-[14px] text-[var(--warning)]">Database unavailable: {snapshot.unavailableReason}</p> : null}
        <InboundCaptureForm queued={snapshot.queuedCount} />
      </section>

      <section className="mt-4 border-y border-[var(--border)] py-4">
        <h2 className="text-[16px] font-semibold">3. Review a prepared plan</h2>
        {snapshot.inboundOpportunities.length ? (
          <ul className="mt-3 divide-y divide-[var(--border)]">
            {snapshot.inboundOpportunities.map((item) => (
              <li key={item.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 text-[14px]">
                <div className="min-w-0">
                  <Link href={`/leads/${item.leadId}`} className="font-medium text-[var(--accent)]">{item.company}</Link>
                  <p className="mt-1 text-[13px] text-[var(--text-secondary)]">{item.subject}</p>
                  <p className="mt-1 text-[12px] text-[var(--text-muted)]">{kindLabel[item.kind]} | {statusLabel[item.status]}{item.qualityScore !== null ? ` | QA ${item.qualityScore}/100` : ""}</p>
                </div>
                <div className="flex items-center gap-3">
                  <Link href={`/leads/${item.leadId}`} className="min-h-11 content-center text-[13px] font-medium text-[var(--accent)]">Open plan</Link>
                  <time className="shrink-0 text-[12px] text-[var(--text-muted)]">{workspaceDate(item.receivedAt)}</time>
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 py-4 text-[14px] text-[var(--text-secondary)]">No incoming opportunities yet.</p>}
      </section>

      <section className="mt-4 border-y border-[var(--border)] py-4">
        <h2 className="text-[16px] font-semibold">Other messages</h2>
        {snapshot.items.length ? (
          <ul className="mt-3 divide-y divide-[var(--border)]">
            {snapshot.items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 text-[14px]">
                <div className="min-w-0">
                  <p className="font-medium">{item.subject}</p>
                  <p className="mt-1 text-[13px] text-[var(--text-secondary)]"><Link href={`/leads/${item.leadId}`} className="text-[var(--accent)]">{item.company}</Link> - {item.roleTitle} - {item.kind}</p>
                </div>
                <time className="shrink-0 text-[12px] text-[var(--text-muted)]">{workspaceDate(item.occurredAt)}</time>
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 py-4 text-[14px] text-[var(--text-secondary)]">No other replies are visible yet.</p>}
      </section>
    </AppShell>
  );
}
