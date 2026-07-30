import Link from "next/link";
import { MessageSquare } from "lucide-react";
import { cn } from "@/lib/cn";
import type { LeadSummary } from "@/lib/lead-summary";
import { StageChip } from "./stage-chip";

function initials(company: string) {
  return company
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function LeadCard({ lead }: { lead: LeadSummary }) {
  const isReply = lead.stage === "replied";

  return (
    <article
      className={cn(
        "relative rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-3 shadow-[var(--shadow-card)]",
        isReply && "border-l-2 border-l-[var(--accent)]",
      )}
    >
      <Link
        href={`/leads/${lead.id}`}
        className="block rounded-[var(--radius-control)]"
      >
        <div className="flex items-start gap-3">
          <div className="flex size-6 shrink-0 items-center justify-center rounded-md bg-[var(--bg-subtle)] text-[12px] font-semibold text-[var(--text-secondary)]">
            {initials(lead.company)}
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-[14px] font-semibold text-[var(--text-primary)]">
              {lead.company}
            </h3>
            <p className="truncate text-[12px] text-[var(--text-muted)]">
              {lead.roleTitle}
            </p>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <StageChip stage={lead.stage} />
          <span className="text-[12px] text-[var(--text-muted)]">
            {lead.addedLabel}
          </span>
          {lead.notesCount > 0 ? (
            <span className="ml-auto inline-flex items-center gap-1 rounded-[var(--radius-chip)] bg-[var(--bg-subtle)] px-2 py-1 text-[12px] text-[var(--text-muted)]">
              <MessageSquare size={16} strokeWidth={1.75} />
              {lead.notesCount}
            </span>
          ) : null}
        </div>
      </Link>
    </article>
  );
}
