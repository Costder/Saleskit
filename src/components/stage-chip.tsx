import { cn } from "@/lib/cn";
import { stageDisplay } from "@/lib/stages";
import type { LeadStage } from "@/lib/types";

const toneClass = {
  accent: "bg-[var(--accent-soft)] text-[var(--accent)]",
  danger: "bg-[var(--danger-soft)] text-[var(--danger)]",
  info: "bg-[var(--info-soft)] text-[var(--info)]",
  muted: "bg-[var(--bg-subtle)] text-[var(--text-muted)]",
  success: "bg-[var(--success-soft)] text-[var(--success)]",
  warning: "bg-[var(--warning-soft)] text-[var(--warning)]",
};

export function StageChip({
  className,
  stage,
}: {
  className?: string;
  stage: LeadStage;
}) {
  const display = stageDisplay[stage];

  return (
    <span
      className={cn(
        "inline-flex min-h-6 items-center rounded-[var(--radius-chip)] px-2 text-[12px] font-semibold leading-none",
        toneClass[display.tone],
        className,
      )}
    >
      {display.label}
    </span>
  );
}
