"use client";

import type { LeadSummary } from "@/lib/lead-summary";
import { LeadCard } from "./lead-card";

export function KanbanColumn({
  conversion,
  leads,
  onAddLead,
  title,
}: {
  conversion: string;
  leads: LeadSummary[];
  onAddLead: () => void;
  title: string;
}) {
  return (
    <section className="min-w-0 flex-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3">
      <header className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
          {title}
        </h2>
        <span className="rounded-[var(--radius-chip)] bg-[var(--bg-subtle)] px-2 py-1 text-[12px] font-medium text-[var(--text-secondary)]">
          {leads.length}
        </span>
      </header>
      <p className="mb-3 hidden text-[12px] text-[var(--text-muted)] xl:block">
        {conversion} leads in this stage
      </p>
      <div className="space-y-3">
        {leads.map((lead) => (
          <LeadCard key={lead.id} lead={lead} />
        ))}
      </div>
      <button
        type="button"
        onClick={onAddLead}
        className="mt-3 flex min-h-11 w-full items-center rounded-[var(--radius-control)] px-3 text-left text-[14px] text-[var(--text-secondary)]"
      >
        + Add lead
      </button>
    </section>
  );
}
