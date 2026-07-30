import Link from "next/link";
import { ArrowRight, Bot, CheckCircle2, Map, PhoneCall, Send } from "lucide-react";
import { connection } from "next/server";
import { AppShell } from "@/components/app-shell";

const steps = [
  {
    title: "Handle incoming offers and replies",
    body: "Open Offers and replies, paste the message, press Save incoming message, then press Prepare next message. Open the plan to review the suggested reply, call questions, close plan, and quality score. Nothing is sent automatically.",
  },
  {
    title: "Find roles",
    body: "Open Run agents and press Find roles. JobPilot reads fresh HN job posts without spending model tokens and adds only new prospects.",
  },
  {
    title: "Research the company and opportunity",
    body: "Press Research next company. JobPilot gathers public company and opportunity evidence, then saves a close strategy, first move, risks, and source links on the lead.",
  },
  {
    title: "Qualify the best leads",
    body: "Press Qualify next 2. The worker scores the source record plus saved company research, then the manager verifies it. A passed lead moves into Qualified automatically.",
  },
  {
    title: "Prepare outreach",
    body: "Press Prepare outreach after you have qualified leads. JobPilot creates reviewed drafts and never sends them by itself.",
  },
  {
    title: "Prepare for calls and aftercare",
    body: "When someone replies or books time, press Prepare a call. After an accepted offer, press Start aftercare for a day-0, week-1, and first-90-day relationship plan.",
  },
];

export default async function PlaybookPage() {
  await connection();

  return (
    <AppShell active="playbook">
      <div className="space-y-8">
        <section className="border-y border-[var(--border)] py-5">
          <h1 className="text-[26px] font-semibold">JobPilot: the simple version</h1>
          <p className="mt-2 max-w-3xl text-[15px] leading-7 text-[var(--text-secondary)]">
            Your job is to choose where to focus. JobPilot does the repeated research, sorting, drafting, and preparation work in small logged batches.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link href="/tour" className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-[14px] font-medium text-[var(--bg-surface)]">
              <Map size={18} strokeWidth={1.75} />
              Start guided tour
            </Link>
            <Link href="/command-center" className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border)] px-4 text-[14px] font-medium text-[var(--text-secondary)]">
              <Bot size={18} strokeWidth={1.75} />
              Run agents
            </Link>
          </div>
        </section>

        <section>
          <h2 className="text-[18px] font-semibold">Do this in order</h2>
          <ol className="mt-4 grid gap-3 md:grid-cols-2">
            {steps.map((step, index) => (
              <li key={step.title} className="border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]">
                <div className="flex gap-3">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-[var(--accent-soft)] text-[14px] font-semibold text-[var(--accent)]">{index + 1}</span>
                  <div>
                    <h3 className="text-[16px] font-semibold">{step.title}</h3>
                    <p className="mt-1 text-[14px] leading-6 text-[var(--text-secondary)]">{step.body}</p>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="grid gap-4 lg:grid-cols-3">
          <div className="border-t-2 border-[var(--accent)] pt-3">
            <CheckCircle2 size={20} className="text-[var(--success)]" strokeWidth={1.75} />
            <h2 className="mt-3 text-[16px] font-semibold">What runs itself</h2>
            <p className="mt-1 text-[14px] leading-6 text-[var(--text-secondary)]">Finding roles, incoming-message triage, company research, close strategy, fit scoring, manager checks, draft creation, usage tracking, call briefs, and aftercare.</p>
          </div>
          <div className="border-t-2 border-[var(--accent)] pt-3">
            <Send size={20} className="text-[var(--accent)]" strokeWidth={1.75} />
            <h2 className="mt-3 text-[16px] font-semibold">What you decide</h2>
            <p className="mt-1 text-[14px] leading-6 text-[var(--text-secondary)]">Only high-consequence actions: sending a message, submitting an application, or accepting a meeting.</p>
          </div>
          <div className="border-t-2 border-[var(--accent)] pt-3">
            <PhoneCall size={20} className="text-[var(--accent)]" strokeWidth={1.75} />
            <h2 className="mt-3 text-[16px] font-semibold">Calls</h2>
            <p className="mt-1 text-[14px] leading-6 text-[var(--text-secondary)]">JobPilot prepares call-ready briefs. It does not dial people or invent contact details; a real phone path must exist first.</p>
          </div>
        </section>

        <section className="border border-[var(--border)] bg-[var(--bg-subtle)] p-4 md:p-5">
          <h2 className="text-[18px] font-semibold">Demo in 90 seconds</h2>
          <ol className="mt-3 space-y-2 text-[14px] leading-6 text-[var(--text-secondary)]">
            <li>1. Open Run agents and show that Local Codex is ready.</li>
            <li>2. Open Offers and replies, paste an example offer, and press Prepare next message.</li>
            <li>3. Open its plan to show the source-cited reply, call questions, close plan, and QA score.</li>
            <li>4. Run Find roles to show a free source scan and automatic deduplication.</li>
            <li>5. Run Research next company and Qualify next 2 to show research plus manager verification.</li>
            <li>6. Open Reports to show model, prompt size, token use, latency, and cost source for every run.</li>
          </ol>
          <Link href="/stats" className="mt-4 inline-flex min-h-11 items-center gap-2 text-[14px] font-medium text-[var(--accent)]">
            Open reports <ArrowRight size={18} strokeWidth={1.75} />
          </Link>
        </section>
      </div>
    </AppShell>
  );
}
