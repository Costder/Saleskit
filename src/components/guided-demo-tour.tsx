"use client";

import { type ComponentType } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  HandHeart,
  Inbox,
  Kanban,
  PhoneCall,
  Play,
  SearchCheck,
  Target,
} from "lucide-react";
import { demoTourSpeeds, demoTourSteps, type DemoTourSpeed } from "@/lib/demo-tour";
import { useDemoTour } from "./demo-tour-provider";

const icons: Record<string, ComponentType<{ size?: number; strokeWidth?: number }>> = {
  "Agent controls": HandHeart,
  "Demo pipeline": Kanban,
  "Offers and replies": Inbox,
  Reports: BarChart3,
  "Reviewed lead": SearchCheck,
  "Relationship care": PhoneCall,
  "Target and fit": Target,
};

function statusLabel(status: "complete" | "idle" | "paused" | "playing"): string {
  if (status === "playing") return "Autoplay is moving through the prepared demo screens.";
  if (status === "paused") return "Paused on the current prepared demo screen.";
  if (status === "complete") return "The prepared demo is complete. Restart it any time.";
  return "Press Play and JobPilot will run the prepared local demo for you.";
}

export function GuidedDemoTour() {
  const tour = useDemoTour();
  const step = demoTourSteps[tour.activeStep];
  const Icon = icons[step.label] ?? Target;
  const previousStep = tour.activeStep > 0 ? demoTourSteps[tour.activeStep - 1] : null;
  const nextStep = tour.activeStep < demoTourSteps.length - 1 ? demoTourSteps[tour.activeStep + 1] : null;

  return (
    <div className="space-y-6">
      <section className="border-y border-[var(--border)] py-5">
        <p className="text-[12px] font-medium uppercase text-[var(--accent)]">Autopilot demo</p>
        <h1 className="mt-2 max-w-3xl text-[26px] font-semibold leading-tight">
          From first lead to a relationship worth keeping.
        </h1>
        <p className="mt-3 max-w-3xl text-[15px] leading-7 text-[var(--text-secondary)]">
          Press Play and watch JobPilot move through prepared local records: target fit, inbound work, pipeline, research, relationship care, controls, and reports.
        </p>
        <div className="mt-4 flex items-start gap-3 border-l-2 border-[var(--success)] pl-3 text-[14px] leading-6 text-[var(--text-secondary)]">
          <CheckCircle2 className="mt-0.5 shrink-0 text-[var(--success)]" size={19} strokeWidth={1.75} />
          <p>Demo-safe by design: this player only navigates. It never sends, applies, calls, schedules, accepts, or runs an agent.</p>
        </div>
      </section>

      <section className="border-y border-[var(--border)] py-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-[18px] font-semibold">Play the demo</h2>
            <p aria-live="polite" className="mt-1 text-[14px] text-[var(--text-secondary)]">{statusLabel(tour.status)}</p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="block">
              <span className="block text-[12px] font-medium text-[var(--text-muted)]">Speed</span>
              <select
                aria-label="Demo speed"
                className="mt-1 min-h-11 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-[14px] font-medium text-[var(--text-primary)]"
                onChange={(event) => tour.setSpeed(Number(event.target.value) as DemoTourSpeed)}
                value={tour.speed}
              >
                {demoTourSpeeds.map((speed) => <option key={speed} value={speed}>{speed}x</option>)}
              </select>
            </label>
            <button
              className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-[14px] font-medium text-[var(--bg-surface)]"
              onClick={tour.start}
              type="button"
            >
              <Play aria-hidden="true" size={18} strokeWidth={1.75} />
              Play demo
            </button>
          </div>
        </div>
      </section>

      <section aria-label="Tour steps" className="border-y border-[var(--border)] py-3">
        <label className="block sm:hidden">
          <span className="text-[12px] font-medium text-[var(--text-muted)]">Choose a demo step</span>
          <select
            className="mt-1 min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-[14px] font-medium text-[var(--text-primary)]"
            onChange={(event) => tour.goToStep(Number(event.target.value))}
            value={tour.activeStep}
          >
            {demoTourSteps.map((item, index) => (
              <option key={item.title} value={index}>{index + 1}. {item.title}</option>
            ))}
          </select>
        </label>
        <div className="hidden gap-2 sm:grid sm:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-7">
          {demoTourSteps.map((item, index) => {
            const selected = index === tour.activeStep;
            return (
              <button
                aria-current={selected ? "step" : undefined}
                className={`flex min-h-11 items-start gap-2 rounded-[var(--radius-control)] border px-3 py-2 text-left text-[13px] font-medium ${
                  selected
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "border-[var(--border)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                }`}
                key={item.title}
                onClick={() => tour.goToStep(index)}
                type="button"
              >
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full border border-current text-[12px]">{index + 1}</span>
                <span>{item.title}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section aria-live="polite" className="border-y border-[var(--border)] py-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-[var(--accent-soft)] text-[var(--accent)]">
              <Icon size={22} strokeWidth={1.75} />
            </span>
            <div>
              <p className="text-[12px] font-medium uppercase text-[var(--text-muted)]">Step {tour.activeStep + 1} of {demoTourSteps.length}</p>
              <h2 className="mt-1 text-[22px] font-semibold leading-tight">{step.title}</h2>
            </div>
          </div>
          <button
            className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-[14px] font-medium text-[var(--bg-surface)]"
            onClick={() => tour.goToStep(tour.activeStep)}
            type="button"
          >
            Preview {step.label}
            <ArrowRight aria-hidden="true" size={18} strokeWidth={1.75} />
          </button>
        </div>

        <p className="mt-5 max-w-3xl border-l-2 border-[var(--accent)] pl-3 text-[15px] leading-7 text-[var(--text-secondary)]">
          <span className="font-semibold text-[var(--text-primary)]">Say this: </span>
          {step.presenterCue}
        </p>

        <div className="mt-6 grid gap-5 md:grid-cols-3">
          <div className="border-t-2 border-[var(--accent)] pt-3">
            <h3 className="text-[14px] font-semibold">You do</h3>
            <p className="mt-2 text-[14px] leading-6 text-[var(--text-secondary)]">{step.youDo}</p>
          </div>
          <div className="border-t-2 border-[var(--accent)] pt-3">
            <h3 className="text-[14px] font-semibold">JobPilot does</h3>
            <p className="mt-2 text-[14px] leading-6 text-[var(--text-secondary)]">{step.systemDoes}</p>
          </div>
          <div className="border-t-2 border-[var(--accent)] pt-3">
            <h3 className="text-[14px] font-semibold">You stay in control</h3>
            <p className="mt-2 text-[14px] leading-6 text-[var(--text-secondary)]">{step.yourControl}</p>
          </div>
        </div>
      </section>

      <nav aria-label="Tour controls" className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
        {previousStep ? (
          <button
            className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border)] px-4 text-[14px] font-medium text-[var(--text-secondary)]"
            onClick={tour.previous}
            type="button"
          >
            <ArrowLeft aria-hidden="true" size={18} strokeWidth={1.75} />
            Back
          </button>
        ) : <span className="min-h-11" />}
        {nextStep ? (
          <button
            className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-[14px] font-medium text-[var(--bg-surface)]"
            onClick={tour.next}
            type="button"
          >
            Next: {nextStep.title}
            <ArrowRight aria-hidden="true" size={18} strokeWidth={1.75} />
          </button>
        ) : (
          <button
            className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-[14px] font-medium text-[var(--bg-surface)]"
            onClick={tour.restart}
            type="button"
          >
            Restart demo
            <ArrowRight aria-hidden="true" size={18} strokeWidth={1.75} />
          </button>
        )}
      </nav>
    </div>
  );
}
