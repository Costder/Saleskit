import { connection } from "next/server";
import { ActivityFeed } from "@/components/activity-feed";
import { AgentRoster } from "@/components/agent-roster";
import { AppShell } from "@/components/app-shell";
import { QuotaRing } from "@/components/quota-ring";
import { getOpsDashboardSnapshot } from "@/lib/dashboard-data";

function statusClass(status: string) {
  if (status === "failed" || status === "human_flagged") {
    return "bg-[var(--danger-soft)] text-[var(--danger)]";
  }

  if (status === "rework" || status === "escalated") {
    return "bg-[var(--warning-soft)] text-[var(--warning)]";
  }

  if (status === "approved" || status === "success") {
    return "bg-[var(--success-soft)] text-[var(--success)]";
  }

  if (status === "in_review" || status === "queued") {
    return "bg-[var(--accent-soft)] text-[var(--accent)]";
  }

  return "bg-[var(--bg-subtle)] text-[var(--text-secondary)]";
}

function jobDot(status: string): string {
  if (status === "success") {
    return "bg-[var(--success)]";
  }

  if (status === "recovered") {
    return "bg-[var(--accent)]";
  }

  if (status === "paused") {
    return "bg-[var(--warning)]";
  }

  if (status === "failed") {
    return "bg-[var(--danger)]";
  }

  if (status === "running") {
    return "bg-[var(--warning)]";
  }

  return "bg-[var(--text-muted)]";
}

export default async function OpsPage() {
  await connection();
  const snapshot = await getOpsDashboardSnapshot();

  return (
    <AppShell active="toolkit">
      <div className="space-y-4">
        {snapshot.unavailableReason ? (
          <section className="rounded-[var(--radius-card)] border border-[var(--warning)] bg-[var(--warning-soft)] p-4 text-[14px] text-[var(--warning)]">
            Database unavailable: {snapshot.unavailableReason}
          </section>
        ) : null}
        <AgentRoster agents={snapshot.agents} />
        <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
          <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5">
            <h1 className="text-[22px] font-semibold">Task queue</h1>
            <div className="mt-4 overflow-x-auto">
              {snapshot.taskRows.length > 0 ? (
                <table className="w-full min-w-[720px] text-left text-[14px]">
                  <thead className="text-[12px] font-medium text-[var(--text-muted)]">
                    <tr>
                      <th className="py-2 pr-3">Task</th>
                      <th className="pr-3">Lead</th>
                      <th className="pr-3">Tier</th>
                      <th className="pr-3">Status</th>
                      <th className="pr-3">Age</th>
                      <th>Review audit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {snapshot.taskRows.map((row) => (
                      <tr
                        key={`${row.task}-${row.lead}-${row.age}`}
                        className="border-t border-[var(--border)]"
                      >
                        <td className="py-3 pr-3">{row.task}</td>
                        <td className="pr-3">{row.lead}</td>
                        <td className="pr-3">{row.tier}</td>
                        <td className="pr-3">
                          <span
                            className={`rounded-[var(--radius-chip)] px-2 py-1 text-[12px] font-semibold ${statusClass(
                              row.status,
                            )}`}
                          >
                            {row.status}
                          </span>
                        </td>
                        <td className="pr-3 text-[var(--text-muted)]">{row.age}</td>
                        <td className="text-[var(--text-secondary)]">
                          {row.reviewAudit}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="py-8 text-[14px] text-[var(--text-secondary)]">
                  No tasks are visible in the database.
                </p>
              )}
            </div>
          </section>
          <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5">
            <h2 className="text-[14px] font-semibold">Budget guard</h2>
            <div className="mt-5 flex justify-center">
              <QuotaRing
                current={snapshot.budget.current}
                limit={snapshot.budget.limit}
                label={snapshot.budget.label}
                caption={snapshot.budget.caption}
                tone={snapshot.budget.tone}
              />
            </div>
          </section>
        </div>
        <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5">
          <h2 className="text-[14px] font-semibold">Job health</h2>
          <ul className="mt-4 grid gap-3 md:grid-cols-3">
            {snapshot.jobHealth.map((row) => (
              <li
                key={row.job}
                className="flex min-h-11 items-center justify-between gap-3 rounded-[var(--radius-control)] bg-[var(--bg-subtle)] px-3"
              >
                <span className="text-[14px] font-medium">{row.job}</span>
                <span className="inline-flex items-center gap-2 text-[12px] text-[var(--text-muted)]">
                  <span className={`size-2 rounded-full ${jobDot(row.status)}`} />
                  {row.lastRun}
                </span>
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5">
          <h2 className="text-[14px] font-semibold">Escalations</h2>
          <ul className="mt-4 space-y-3">
            {snapshot.escalations.map((item) => (
              <li
                key={item.title}
                className="rounded-[var(--radius-control)] border border-[var(--border)] p-3"
              >
                <p className="text-[14px] font-semibold">{item.title}</p>
                <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
                  {item.body}
                </p>
              </li>
            ))}
          </ul>
        </section>
        {snapshot.activity.length > 0 ? (
          <ActivityFeed items={snapshot.activity} />
        ) : (
          <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5">
            <h2 className="text-[14px] font-semibold">Live activity</h2>
            <p className="mt-3 text-[14px] text-[var(--text-secondary)]">
              No reply, resume click, or call events are visible yet.
            </p>
          </section>
        )}
      </div>
    </AppShell>
  );
}
