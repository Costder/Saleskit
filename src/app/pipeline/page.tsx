import { connection } from "next/server";
import { AppShell } from "@/components/app-shell";
import { PipelineBoard } from "@/components/pipeline-board";
import { getPipelineSnapshot } from "@/lib/pipeline-data";

export default async function PipelinePage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string; q?: string }>;
}) {
  await connection();
  const { new: shouldAddLead, q } = await searchParams;
  const snapshot = await getPipelineSnapshot();

  return (
    <AppShell active="pipeline">
      <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5" data-demo-focus="pipeline">
        <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-[22px] font-semibold leading-tight">Pipeline</h1>
            <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
              Move every lead toward a booked call.
            </p>
          </div>
        </header>
        {snapshot.unavailableReason ? (
          <p className="mb-4 rounded-[var(--radius-control)] bg-[var(--warning-soft)] p-3 text-[14px] text-[var(--warning)]">
            Database unavailable: {snapshot.unavailableReason}
          </p>
        ) : null}
        <PipelineBoard
          initialAddLead={shouldAddLead === "1"}
          initialSearch={q ?? ""}
          leads={snapshot.leads}
          showFilters
        />
      </section>
    </AppShell>
  );
}
