import Link from "next/link";
import { connection } from "next/server";
import { AppShell } from "@/components/app-shell";
import { getRelationshipWorkspaceSnapshot } from "@/lib/aftercare-data";

function stateLabel(value: "blocked" | "completed" | "due_today" | "overdue" | "upcoming"): string {
  if (value === "blocked") return "Needs help";
  if (value === "completed") return "Done";
  if (value === "due_today") return "Due today";
  if (value === "overdue") return "Overdue";
  return "Coming up";
}

function stateClass(value: "blocked" | "completed" | "due_today" | "overdue" | "upcoming"): string {
  if (value === "blocked" || value === "overdue") return "bg-[var(--danger-soft)] text-[var(--danger)]";
  if (value === "due_today") return "bg-[var(--warning-soft)] text-[var(--warning)]";
  if (value === "completed") return "bg-[var(--success-soft)] text-[var(--success)]";
  return "bg-[var(--accent-soft)] text-[var(--accent)]";
}

export default async function AftercarePage() {
  await connection();
  const snapshot = await getRelationshipWorkspaceSnapshot();
  const needsAttention = snapshot.attention.blocked + snapshot.attention.dueToday + snapshot.attention.overdue;

  return (
    <AppShell active="aftercare">
      <section className="border-y border-[var(--border)] py-4">
        <h1 className="text-[22px] font-semibold xl:hidden">Relationship care</h1>
        <p className="mt-1 max-w-3xl text-[14px] leading-6 text-[var(--text-secondary)]">
          Closing is day 0. Start with the one relationship action that needs your judgment, then save what happened so the next check-in stays grounded.
        </p>
        {snapshot.unavailableReason ? <p className="mt-3 text-[14px] text-[var(--warning)]">Database unavailable: {snapshot.unavailableReason}</p> : null}
      </section>

      <section className="grid gap-3 border-b border-[var(--border)] py-4 sm:grid-cols-3">
        <div className="border-l-2 border-[var(--danger)] pl-3">
          <p className="text-[12px] font-medium text-[var(--text-muted)]">Overdue</p>
          <p className="mt-1 text-[24px] font-semibold tabular-nums">{snapshot.attention.overdue}</p>
        </div>
        <div className="border-l-2 border-[var(--warning)] pl-3">
          <p className="text-[12px] font-medium text-[var(--text-muted)]">Due today</p>
          <p className="mt-1 text-[24px] font-semibold tabular-nums">{snapshot.attention.dueToday}</p>
        </div>
        <div className="border-l-2 border-[var(--danger)] pl-3">
          <p className="text-[12px] font-medium text-[var(--text-muted)]">Needs help</p>
          <p className="mt-1 text-[24px] font-semibold tabular-nums">{snapshot.attention.blocked}</p>
        </div>
      </section>

      <section className="py-4" data-demo-focus="relationship-queue">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-[18px] font-semibold">Your relationship queue</h2>
          <p className="text-[13px] text-[var(--text-muted)]">
            {needsAttention ? `${needsAttention} task${needsAttention === 1 ? "" : "s"} needs attention` : "Nothing needs attention right now"}
          </p>
        </div>
        {snapshot.relationships.length ? (
          <ul className="mt-3 divide-y divide-[var(--border)] border-y border-[var(--border)]">
            {snapshot.relationships.map((relationship) => {
              const milestone = relationship.nextMilestone;
              return (
                <li key={relationship.leadId} className="flex flex-wrap items-start justify-between gap-4 py-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/leads/${relationship.leadId}`} className="text-[15px] font-semibold text-[var(--accent)]">
                        {relationship.company}
                      </Link>
                      <span className={`rounded-[var(--radius-chip)] px-2 py-1 text-[12px] font-semibold ${stateClass(milestone.attention)}`}>
                        {stateLabel(milestone.attention)}
                      </span>
                    </div>
                    <p className="mt-1 text-[13px] text-[var(--text-muted)]">{relationship.contact} - {relationship.roleTitle}</p>
                    <p className="mt-3 text-[14px] leading-6 text-[var(--text-secondary)]">
                      <span className="font-medium text-[var(--text-primary)]">Do this next: </span>
                      {milestone.nextAction}
                    </p>
                  </div>
                  <Link href={`/leads/${relationship.leadId}`} className="inline-flex min-h-11 items-center rounded-[var(--radius-control)] border border-[var(--border)] px-3 text-[14px] font-medium text-[var(--text-secondary)]">
                    Open plan
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="mt-3 border-y border-[var(--border)] py-6">
            <p className="max-w-2xl text-[14px] leading-6 text-[var(--text-secondary)]">
              No relationship plans exist yet. Start the 90-day plan for a lead you marked closed won.
            </p>
            <Link
              href="/command-center"
              className="mt-4 inline-flex min-h-11 items-center rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-[14px] font-medium text-[var(--bg-surface)]"
            >
              Create a relationship plan
            </Link>
          </div>
        )}
      </section>
    </AppShell>
  );
}
