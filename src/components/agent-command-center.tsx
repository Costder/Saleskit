"use client";

import { useActionState } from "react";
import { BookOpen, FilePenLine, HandHeart, PhoneCall, Search, Sparkles } from "lucide-react";
import Link from "next/link";
import { initialAgentCommandState } from "@/app/command-center/action-state";
import { runAgentCommandAction } from "@/app/command-center/actions";

type Command = "aftercare" | "brief" | "discover" | "draft" | "qualify" | "research";

type AgentCommandCenterProps = {
  attention: string | null;
  callReady: number;
  localCodexReady: boolean;
  qualified: number;
  researched: number;
  relationshipAttention: number;
  researching: number;
  won: number;
};

const commands: Array<{
  command: Command;
  detail: string;
  icon: typeof Search;
  label: string;
  metric: (props: AgentCommandCenterProps) => string;
  title: string;
}> = [
  {
    command: "discover",
    detail: "Pull fresh Who Is Hiring roles with the free parser. No model call.",
    icon: Search,
    label: "Find roles",
    metric: () => "Free source scan",
    title: "1. Find new roles",
  },
  {
    command: "research",
    detail: "Research one company, people, call questions, and close plan. QA checks it before it counts.",
    icon: Search,
    label: "Research next company",
    metric: ({ researched }) => `${researched} researched`,
    title: "2. Research company and opportunity",
  },
  {
    command: "qualify",
    detail: "Score two QA-approved prospects. A manager checks every qualification.",
    icon: Sparkles,
    label: "Qualify next 2",
    metric: ({ researching }) => `${researching} awaiting research`,
    title: "3. Qualify leads",
  },
  {
    command: "draft",
    detail: "Create up to two reviewed outreach drafts for qualified leads. Nothing is sent.",
    icon: FilePenLine,
    label: "Prepare outreach",
    metric: ({ qualified }) => `${qualified} qualified`,
    title: "4. Prepare outreach",
  },
  {
    command: "brief",
    detail: "Build one call brief only when a lead has replied or a meeting is booked.",
    icon: PhoneCall,
    label: "Prepare a call",
    metric: ({ callReady }) => `${callReady} call-ready`,
    title: "5. Prepare the call",
  },
  {
    command: "aftercare",
    detail: "After a win, create a QA-checked plan with dated relationship tasks. Later reminders run locally with no extra model call.",
    icon: HandHeart,
    label: "Create relationship plan",
    metric: ({ relationshipAttention, won }) => relationshipAttention ? `${relationshipAttention} needs attention` : `${won} won`,
    title: "6. Keep the relationship healthy",
  },
];

export function AgentCommandCenter(props: AgentCommandCenterProps) {
  const [state, formAction, pending] = useActionState(
    runAgentCommandAction,
    initialAgentCommandState,
  );

  return (
    <div className="space-y-4" data-demo-focus="agent-controls">
      <section className="border-y border-[var(--border)] py-4 md:flex md:items-end md:justify-between md:gap-6">
        <div>
          <h1 className="text-[22px] font-semibold">Run JobPilot</h1>
          <p className="mt-1 max-w-2xl text-[14px] leading-6 text-[var(--text-secondary)]">
            Start at step 1 and run the next step only when it has work. Every run is logged with its model and token use.
          </p>
        </div>
        <Link href="/playbook" className="mt-3 inline-flex min-h-11 items-center gap-2 text-[14px] font-medium text-[var(--accent)] md:mt-0">
          <BookOpen size={18} strokeWidth={1.75} />
          Open simple guide
        </Link>
      </section>

      {!props.localCodexReady ? (
        <section className="border border-[var(--warning)] bg-[var(--warning-soft)] p-4 text-[14px] text-[var(--warning)]">
          Local Codex is not ready. Open Settings, choose Local Codex CLI, then save.
        </section>
      ) : null}

      {props.attention ? (
        <section className="border border-[var(--warning)] bg-[var(--warning-soft)] p-4 text-[14px] text-[var(--warning)]">
          Latest agent run needs attention: {props.attention}
        </section>
      ) : null}

      <div className="grid gap-3 md:grid-cols-2">
        {commands.map(({ command, detail, icon: Icon, label, metric, title }) => (
          <section key={command} className="border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-[var(--accent-soft)] text-[var(--accent)]">
                  <Icon size={20} strokeWidth={1.75} />
                </span>
                <div>
                  <h2 className="text-[16px] font-semibold">{title}</h2>
                  <p className="mt-1 text-[13px] leading-5 text-[var(--text-secondary)]">{detail}</p>
                </div>
              </div>
              <span className="shrink-0 text-[12px] font-medium text-[var(--text-muted)]">{metric(props)}</span>
            </div>
            <form action={formAction} className="mt-4">
              <input name="command" type="hidden" value={command} />
              <button
                className="min-h-11 rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-[14px] font-medium text-[var(--bg-surface)] disabled:cursor-not-allowed disabled:opacity-60"
                disabled={pending || (!props.localCodexReady && command !== "discover")}
                type="submit"
              >
                {pending ? "Working..." : label}
              </button>
            </form>
            {command === "aftercare" ? (
              <Link href="/aftercare" className="mt-3 inline-flex min-h-11 items-center text-[14px] font-medium text-[var(--accent)]">
                Review relationship tasks
              </Link>
            ) : null}
          </section>
        ))}
      </div>

      <p aria-live="polite" className={`min-h-5 text-[14px] ${state.status === "error" ? "text-[var(--danger)]" : "text-[var(--success)]"}`}>
        {state.message}
      </p>
    </div>
  );
}
