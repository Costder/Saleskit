import {
  AlertTriangle,
  Calendar,
  Eye,
  MessageSquare,
  Send,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import type { ActivityItem } from "@/lib/mock-data";

const activityIcon = {
  call_booked: Calendar,
  escalation: AlertTriangle,
  lead_ingested: Sparkles,
  reply_detected: MessageSquare,
  resume_click: Eye,
  touch_sent: Send,
};

const activityTone = {
  call_booked: "bg-[var(--success-soft)] text-[var(--success)]",
  escalation: "bg-[var(--warning-soft)] text-[var(--warning)]",
  lead_ingested: "bg-[var(--bg-subtle)] text-[var(--text-muted)]",
  reply_detected: "bg-[var(--accent-soft)] text-[var(--accent)]",
  resume_click: "bg-[var(--info-soft)] text-[var(--info)]",
  touch_sent: "bg-[var(--info-soft)] text-[var(--info)]",
};

export function ActivityFeed({ items }: { items: ActivityItem[] }) {
  return (
    <section
      aria-live="polite"
      className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5"
    >
      <header className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
          Live activity
        </h2>
        <span className="inline-flex items-center gap-2 text-[12px] text-[var(--text-muted)]">
          <span className="size-1.5 rounded-full bg-[var(--success)] motion-safe:animate-pulse" />
          Live
        </span>
      </header>
      <ul className="space-y-4">
        {items.map((item) => {
          const Icon = activityIcon[item.type];
          return (
            <li key={item.id} className="flex gap-3">
              <span
                className={`flex size-7 shrink-0 items-center justify-center rounded-full ${activityTone[item.type]}`}
              >
                <Icon size={16} strokeWidth={1.75} />
              </span>
              <span>
                <span className="block text-[14px] text-[var(--text-primary)]">
                  {item.title}
                </span>
                <span className="text-[12px] text-[var(--text-muted)]">
                  {item.time}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      <Link
        href="/inbox"
        className="mt-4 inline-flex min-h-11 items-center text-[14px] font-medium text-[var(--accent)]"
      >
        View all activity
      </Link>
    </section>
  );
}
