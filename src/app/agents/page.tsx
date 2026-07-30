import { connection } from "next/server";
import { AgentRoster } from "@/components/agent-roster";
import { AppShell } from "@/components/app-shell";
import { getOpsDashboardSnapshot } from "@/lib/dashboard-data";

export default async function AgentsPage() {
  await connection();
  const snapshot = await getOpsDashboardSnapshot();

  return (
    <AppShell active="agents">
      <div className="space-y-4">
        {snapshot.unavailableReason ? <section className="rounded-[var(--radius-card)] border border-[var(--warning)] bg-[var(--warning-soft)] p-4 text-[14px] text-[var(--warning)]">Database unavailable: {snapshot.unavailableReason}</section> : null}
        <AgentRoster agents={snapshot.agents} />
        <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5">
          <h1 className="text-[22px] font-semibold">Agent health</h1>
          <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {snapshot.jobHealth.map((job) => (
              <div key={job.job} className="border-t border-[var(--border)] pt-3">
                <p className="text-[14px] font-medium">{job.job}</p>
                <p className="mt-1 text-[13px] text-[var(--text-secondary)]">{job.status.replaceAll("_", " ")} - {job.lastRun}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
