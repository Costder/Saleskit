import {
  BarChart3,
  Briefcase,
  Calendar,
  FileText,
  MessageSquare,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import type { StatMetric } from "@/lib/mock-data";

const iconMap = {
  calendar: Calendar,
  file: FileText,
  offer: Briefcase,
  rate: BarChart3,
  reply: MessageSquare,
};

export function StatCard({
  className = "",
  metric,
}: {
  className?: string;
  metric: StatMetric;
}) {
  const Icon = iconMap[metric.icon];
  const TrendIcon = metric.trendDirection === "down" ? TrendingDown : TrendingUp;
  const trendTone =
    metric.trendDirection === "down"
      ? "text-[var(--danger)]"
      : metric.trendDirection === "up"
        ? "text-[var(--success)]"
        : "text-[var(--text-muted)]";

  return (
    <article className={`min-w-[152px] flex-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:min-w-0 md:p-5 ${className}`}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <p className="text-[12px] font-medium text-[var(--text-muted)]">
          {metric.label}
        </p>
        <Icon
          aria-hidden="true"
          size={16}
          strokeWidth={1.75}
          className="text-[var(--text-muted)]"
        />
      </div>
      <p className="text-[30px] font-bold leading-none text-[var(--text-primary)]">
        {metric.value}
      </p>
      <div className="mt-4 flex items-center gap-1 text-[12px] text-[var(--text-muted)]">
        <TrendIcon
          aria-hidden="true"
          size={16}
          strokeWidth={1.75}
          className={trendTone}
        />
        <span>{metric.trend}</span>
      </div>
    </article>
  );
}
