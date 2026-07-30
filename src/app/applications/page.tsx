import Link from "next/link";
import { connection } from "next/server";
import { AppShell } from "@/components/app-shell";
import { stageDisplay } from "@/lib/stages";
import { getApplicationsSnapshot, workspaceDate } from "@/lib/workspace-data";

export default async function ApplicationsPage() {
  await connection();
  const snapshot = await getApplicationsSnapshot();

  return (
    <AppShell active="applications">
      <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5">
        <header className="mb-4">
          <h1 className="text-[22px] font-semibold">Applications</h1>
          <p className="mt-1 text-[14px] text-[var(--text-secondary)]">Every role in the active job search.</p>
        </header>
        {snapshot.unavailableReason ? <p className="mb-4 text-[14px] text-[var(--warning)]">Database unavailable: {snapshot.unavailableReason}</p> : null}
        {snapshot.applications.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-[14px]">
              <thead className="text-[12px] font-medium text-[var(--text-muted)]">
                <tr><th className="pb-2">Company</th><th className="pb-2">Role</th><th className="pb-2">Stage</th><th className="pb-2">Portal</th><th className="pb-2">Added</th></tr>
              </thead>
              <tbody>
                {snapshot.applications.map((application) => (
                  <tr key={application.id} className="border-t border-[var(--border)]">
                    <td className="py-3 font-medium"><Link href={`/leads/${application.id}`} className="text-[var(--accent)]">{application.company}</Link></td>
                    <td className="max-w-[22rem] truncate" title={application.roleTitle}>{application.roleTitle}</td>
                    <td className="text-[var(--text-secondary)]">{stageDisplay[application.stage as keyof typeof stageDisplay].label}</td>
                    <td>{application.appliedViaPortal ? "Applied" : "Not yet"}</td>
                    <td className="text-[var(--text-muted)]">{workspaceDate(application.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="py-8 text-[14px] text-[var(--text-secondary)]">No applications are visible yet.</p>}
      </section>
    </AppShell>
  );
}
