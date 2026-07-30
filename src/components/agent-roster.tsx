import Link from "next/link";
import { Bot, Crown, ShieldCheck } from "lucide-react";
import type { AgentProfile, AgentStatus } from "@/lib/mock-data";

const tierIcon = {
  director: Crown,
  manager: ShieldCheck,
  worker: Bot,
};

const statusClass: Record<AgentStatus, string> = {
  error: "bg-[var(--danger)]",
  escalation: "bg-[var(--warning)]",
  offline: "bg-[var(--text-muted)]",
  online: "bg-[var(--success)]",
  working: "bg-[var(--accent)] motion-safe:animate-pulse",
};

function AgentAvatar({ agent }: { agent: AgentProfile }) {
  const Icon = tierIcon[agent.tier];

  return (
    <span className="relative flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
      <Icon size={16} strokeWidth={1.75} />
      <span
        className={`absolute -bottom-0.5 -right-0.5 size-2 rounded-full ring-2 ring-[var(--bg-surface)] ${statusClass[agent.status]}`}
      />
    </span>
  );
}

function AgentGroup({
  agents,
  label,
}: {
  agents: AgentProfile[];
  label: string;
}) {
  return (
    <section className="rounded-[var(--radius-control)] border border-[var(--border)] p-3">
      <h3 className="mb-3 text-[12px] font-medium text-[var(--text-muted)]">
        {label}
      </h3>
      <div className="flex flex-wrap gap-4">
        {agents.slice(0, 3).map((agent) => (
          <Link
            href="/agents"
            key={agent.name}
            className="flex min-h-11 items-center gap-3 rounded-[var(--radius-control)]"
          >
            <AgentAvatar agent={agent} />
            <span>
              <span className="block text-[14px] font-medium text-[var(--text-primary)]">
                {agent.name}
              </span>
              <span className="block text-[12px] text-[var(--text-muted)]">
                {agent.role}
              </span>
            </span>
          </Link>
        ))}
        {agents.length > 3 ? (
          <span className="flex size-8 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[12px] font-medium text-[var(--text-secondary)]">
            +{agents.length - 3}
          </span>
        ) : null}
      </div>
    </section>
  );
}

export function AgentRoster({ agents }: { agents: AgentProfile[] }) {
  const directors = agents.filter((agent) => agent.tier === "director");
  const managers = agents.filter((agent) => agent.tier === "manager");
  const workers = agents.filter((agent) => agent.tier === "worker");
  const activeCount = agents.filter((agent) => agent.status !== "offline").length;

  return (
    <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5">
      <header className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-[22px] font-semibold leading-tight text-[var(--text-primary)]">
            AI agents
          </h2>
          <p className="text-[14px] text-[var(--text-secondary)]">
            Your team is online and operating.
          </p>
        </div>
        <Link
          href="/agents"
          className="hidden min-h-11 items-center text-[14px] font-medium text-[var(--accent)] sm:inline-flex"
        >
          View all agents
        </Link>
      </header>
      <div className="grid gap-3 lg:grid-cols-[1fr_1.5fr_1.5fr]">
        <AgentGroup agents={directors} label="Director" />
        <AgentGroup agents={managers} label="Managers" />
        <AgentGroup agents={workers} label="Workers" />
      </div>
      <p className="mt-3 text-[12px] text-[var(--text-muted)]">
        {activeCount} {activeCount === 1 ? "agent" : "agents"} active
      </p>
    </section>
  );
}
