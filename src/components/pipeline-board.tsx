"use client";

import { useMemo, useState } from "react";
import { AddLeadForm } from "@/components/add-lead-form";
import { LeadCard } from "@/components/lead-card";
import type { LeadSummary } from "@/lib/lead-summary";
import { kanbanGroups } from "@/lib/stages";
import { KanbanColumn } from "./kanban-column";

const roleTrackLabels = {
  fde: "Forward deployed",
  other: "Other",
  sales_eng: "Sales engineering",
  swe: "Software engineering",
};

const sourceLabels = {
  csv: "CSV",
  email_alert: "Email alerts",
  hn: "HN",
  manual: "Manual",
  referral: "Referral",
  x: "X",
};

export function PipelineBoard({
  initialAddLead = false,
  initialSearch = "",
  leads,
  showFilters = false,
}: {
  initialAddLead?: boolean;
  initialSearch?: string;
  leads: LeadSummary[];
  showFilters?: boolean;
}) {
  const [search, setSearch] = useState(initialSearch);
  const [showAddLead, setShowAddLead] = useState(initialAddLead);
  const [roleTrack, setRoleTrack] = useState<"all" | LeadSummary["roleTrack"]>("all");
  const [source, setSource] = useState<"all" | LeadSummary["source"]>("all");
  const filteredLeads = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return leads.filter((lead) => {
      const matchesSearch =
        !normalizedSearch ||
        [lead.company, lead.contact, lead.roleTitle].some((value) =>
          value.toLowerCase().includes(normalizedSearch),
        );
      const matchesRoleTrack = roleTrack === "all" || lead.roleTrack === roleTrack;
      const matchesSource = source === "all" || lead.source === source;

      return matchesSearch && matchesRoleTrack && matchesSource;
    });
  }, [leads, roleTrack, search, source]);

  function leadsForGroup(stages: readonly string[]) {
    return filteredLeads.filter((lead) => stages.includes(lead.stage));
  }

  return (
    <>
      {showAddLead ? <AddLeadForm onClose={() => setShowAddLead(false)} /> : null}
      {showFilters ? (
        <div className="flex flex-wrap gap-2">
          <input
            aria-label="Search leads"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search leads"
            value={search}
            className="min-h-11 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-[14px]"
          />
          <select
            aria-label="Filter by role track"
            onChange={(event) => setRoleTrack(event.target.value as typeof roleTrack)}
            value={roleTrack}
            className="min-h-11 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-[14px]"
          >
            <option value="all">All role tracks</option>
            {Object.entries(roleTrackLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by source"
            onChange={(event) => setSource(event.target.value as typeof source)}
            value={source}
            className="min-h-11 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-[14px]"
          >
            <option value="all">All sources</option>
            {Object.entries(sourceLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <button
        type="button"
        onClick={() => setShowAddLead(true)}
        className="mt-4 min-h-11 rounded-[var(--radius-control)] border border-[var(--border)] px-4 text-[14px] font-medium text-[var(--text-secondary)] lg:hidden"
      >
        Add lead
      </button>
      <div className="mt-4 hidden gap-3 lg:grid lg:grid-cols-5">
        {kanbanGroups.map((group) => (
          <KanbanColumn
            key={group.id}
            title={group.title}
            leads={leadsForGroup(group.stages)}
            onAddLead={() => setShowAddLead(true)}
            conversion="Live"
          />
        ))}
      </div>
      <div className="mt-4 space-y-2 lg:hidden">
        {kanbanGroups.map((group) => {
          const groupLeads = leadsForGroup(group.stages);

          return (
            <details
              key={group.id}
              open={group.id === "replied"}
              className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] p-3"
            >
              <summary className="flex min-h-11 cursor-pointer items-center justify-between text-[14px] font-semibold">
                <span>{group.title}</span>
                <span className="text-[var(--text-muted)]">{groupLeads.length}</span>
              </summary>
              <div className="mt-3 space-y-3">
                {groupLeads.map((lead) => (
                  <LeadCard key={lead.id} lead={lead} />
                ))}
                {groupLeads.length === 0 ? (
                  <p className="text-[13px] text-[var(--text-muted)]">No leads in this stage.</p>
                ) : null}
                <button
                  type="button"
                  onClick={() => setShowAddLead(true)}
                  className="min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border)] px-3 text-left text-[14px] text-[var(--text-secondary)]"
                >
                  Add lead
                </button>
              </div>
            </details>
          );
        })}
      </div>
    </>
  );
}
