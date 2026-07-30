import Link from "next/link";
import { connection } from "next/server";
import { AppShell } from "@/components/app-shell";
import { getContactsSnapshot } from "@/lib/workspace-data";

export default async function ContactsPage() {
  await connection();
  const snapshot = await getContactsSnapshot();

  return (
    <AppShell active="contacts">
      <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5">
        <header className="mb-4">
          <h1 className="text-[22px] font-semibold">Contacts</h1>
          <p className="mt-1 text-[14px] text-[var(--text-secondary)]">People associated with active opportunities.</p>
        </header>
        {snapshot.unavailableReason ? <p className="mb-4 text-[14px] text-[var(--warning)]">Database unavailable: {snapshot.unavailableReason}</p> : null}
        {snapshot.contacts.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-[14px]">
              <thead className="text-[12px] font-medium text-[var(--text-muted)]">
                <tr><th className="pb-2">Contact</th><th className="pb-2">Company</th><th className="pb-2">Role</th><th className="pb-2">Email</th><th className="pb-2">X</th></tr>
              </thead>
              <tbody>
                {snapshot.contacts.map((contact) => (
                  <tr key={contact.id} className="border-t border-[var(--border)]">
                    <td className="py-3 font-medium">{contact.contactName || "Hiring team"}{contact.contactRole ? <span className="block text-[12px] font-normal text-[var(--text-muted)]">{contact.contactRole}</span> : null}</td>
                    <td><Link href={`/leads/${contact.id}`} className="text-[var(--accent)]">{contact.company}</Link></td>
                    <td>{contact.roleTitle}</td>
                    <td className="text-[var(--text-secondary)]">{contact.contactEmail || "-"}</td>
                    <td className="text-[var(--text-secondary)]">{contact.contactXHandle || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="py-8 text-[14px] text-[var(--text-secondary)]">No named contacts are stored yet.</p>}
      </section>
    </AppShell>
  );
}
