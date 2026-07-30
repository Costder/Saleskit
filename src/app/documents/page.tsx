import Link from "next/link";
import { connection } from "next/server";
import { AppShell } from "@/components/app-shell";
import { getDocumentsSnapshot, workspaceDate } from "@/lib/workspace-data";

export default async function DocumentsPage() {
  await connection();
  const snapshot = await getDocumentsSnapshot();

  return (
    <AppShell active="documents">
      <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5">
        <header className="mb-4">
          <h1 className="text-[22px] font-semibold">Documents</h1>
          <p className="mt-1 text-[14px] text-[var(--text-secondary)]">Research briefs and outreach drafts tied to each lead.</p>
        </header>
        {snapshot.unavailableReason ? <p className="mb-4 text-[14px] text-[var(--warning)]">Database unavailable: {snapshot.unavailableReason}</p> : null}
        {snapshot.documents.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-[14px]">
              <thead className="text-[12px] font-medium text-[var(--text-muted)]">
                <tr><th className="pb-2">Type</th><th className="pb-2">Lead</th><th className="pb-2">Role</th><th className="pb-2">Status</th><th className="pb-2">Updated</th></tr>
              </thead>
              <tbody>
                {snapshot.documents.map((document) => (
                  <tr key={document.id} className="border-t border-[var(--border)]">
                    <td className="py-3 font-medium">{document.kind}</td>
                    <td><Link href={`/leads/${document.leadId}`} className="text-[var(--accent)]">{document.company}</Link></td>
                    <td>{document.roleTitle}</td>
                    <td className="capitalize text-[var(--text-secondary)]">{document.status}</td>
                    <td className="text-[var(--text-muted)]">{workspaceDate(document.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="py-8 text-[14px] text-[var(--text-secondary)]">No briefs or drafts are available yet.</p>}
      </section>
    </AppShell>
  );
}
