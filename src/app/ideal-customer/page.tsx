import { connection } from "next/server";
import { AppShell } from "@/components/app-shell";
import { IdealCustomerWorkspace } from "@/components/ideal-customer-workspace";
import { getIcpWorkspaceSnapshot } from "@/lib/icp-data";

export default async function IdealCustomerPage({
  searchParams,
}: {
  searchParams: Promise<{ lead?: string }>;
}) {
  await connection();
  const { lead } = await searchParams;
  const snapshot = await getIcpWorkspaceSnapshot(lead);

  return (
    <AppShell active="idealCustomer">
      <section className="border-y border-[var(--border)] py-4">
        <h1 className="text-[22px] font-semibold xl:hidden">Target and fit</h1>
        <p className="mt-1 max-w-3xl text-[14px] leading-6 text-[var(--text-secondary)]">
          Save the kind of company and founder you want. Then check whether a lead has a real problem you can help solve and how to package your offer.
        </p>
        {snapshot.unavailableReason ? <p className="mt-3 text-[14px] text-[var(--warning)]">Database unavailable: {snapshot.unavailableReason}</p> : null}
      </section>
      <IdealCustomerWorkspace selectedLeadId={lead ?? null} snapshot={snapshot} />
    </AppShell>
  );
}
