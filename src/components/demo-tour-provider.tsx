"use client";

import { usePathname, useRouter } from "next/navigation";
import { Pause, Play, RotateCcw, SkipBack, SkipForward, Square } from "lucide-react";
import {
  demoTourStepDurationMs,
  demoTourSteps,
  demoTourSpeeds,
  nextDemoTourStep,
  type DemoTourSpeed,
} from "@/lib/demo-tour";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

type PlaybackStatus = "complete" | "idle" | "paused" | "playing";

type StoredDemoTour = {
  activeStep?: unknown;
  speed?: unknown;
  status?: unknown;
};

type DemoTourContextValue = {
  activeStep: number;
  end: () => void;
  goToStep: (index: number) => void;
  isReady: boolean;
  next: () => void;
  pause: () => void;
  previous: () => void;
  restart: () => void;
  resume: () => void;
  setSpeed: (speed: DemoTourSpeed) => void;
  speed: DemoTourSpeed;
  start: () => void;
  status: PlaybackStatus;
};

const demoTourStorageKey = "jobpilot-demo-tour-player";
const DemoTourContext = createContext<DemoTourContextValue | null>(null);

function isDemoTourSpeed(value: unknown): value is DemoTourSpeed {
  return typeof value === "number" && demoTourSpeeds.includes(value as DemoTourSpeed);
}

function isPlaybackStatus(value: unknown): value is PlaybackStatus {
  return value === "complete" || value === "paused" || value === "playing";
}

function clampStep(index: number): number {
  return Math.max(0, Math.min(index, demoTourSteps.length - 1));
}

function ControlButton({
  children,
  disabled = false,
  label,
  onClick,
}: {
  children: ReactNode;
  disabled?: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      aria-label={label}
      className="inline-flex size-10 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] text-[var(--text-secondary)] disabled:cursor-not-allowed disabled:opacity-40"
      disabled={disabled}
      onClick={onClick}
      title={label}
      type="button"
    >
      {children}
    </button>
  );
}

function DemoTourPlaybackDock() {
  const tour = useDemoTour();

  if (!tour.isReady || tour.status === "idle") return null;

  const step = demoTourSteps[tour.activeStep];
  const isComplete = tour.status === "complete";
  const canGoBack = tour.activeStep > 0;
  const canGoForward = nextDemoTourStep(tour.activeStep) !== null;

  return (
    <aside
      aria-label="Autopilot demo controls"
      className="fixed bottom-[calc(72px+env(safe-area-inset-bottom))] left-3 right-3 z-30 border border-[var(--border)] bg-[var(--bg-surface)] p-3 shadow-[var(--shadow-card)] md:left-auto md:right-6 md:w-[380px] xl:bottom-6"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12px] font-semibold uppercase text-[var(--accent)]">Autopilot demo</p>
          <p className="mt-1 truncate text-[14px] font-semibold">{step.title}</p>
          <p className="mt-1 text-[12px] text-[var(--text-muted)]">
            Step {tour.activeStep + 1} of {demoTourSteps.length} {tour.status === "playing" ? "- playing" : isComplete ? "- complete" : "- paused"}
          </p>
        </div>
        <ControlButton label="End demo" onClick={tour.end}>
          <Square aria-hidden="true" size={17} strokeWidth={1.75} />
        </ControlButton>
      </div>

      <div aria-hidden="true" className="mt-3 h-1 overflow-hidden bg-[var(--bg-subtle)]">
        <div
          className="h-full bg-[var(--accent)] transition-[width] duration-300"
          style={{ width: `${((tour.activeStep + 1) / demoTourSteps.length) * 100}%` }}
        />
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ControlButton disabled={!canGoBack} label="Previous demo step" onClick={tour.previous}>
            <SkipBack aria-hidden="true" size={18} strokeWidth={1.75} />
          </ControlButton>
          {tour.status === "playing" ? (
            <ControlButton label="Pause demo" onClick={tour.pause}>
              <Pause aria-hidden="true" size={18} strokeWidth={1.75} />
            </ControlButton>
          ) : (
            <ControlButton label={isComplete ? "Restart demo" : "Play demo"} onClick={isComplete ? tour.restart : tour.resume}>
              {isComplete ? <RotateCcw aria-hidden="true" size={18} strokeWidth={1.75} /> : <Play aria-hidden="true" size={18} strokeWidth={1.75} />}
            </ControlButton>
          )}
          <ControlButton disabled={!canGoForward} label="Next demo step" onClick={tour.next}>
            <SkipForward aria-hidden="true" size={18} strokeWidth={1.75} />
          </ControlButton>
        </div>
        <label className="flex items-center gap-2 text-[12px] font-medium text-[var(--text-muted)]">
          Speed
          <select
            aria-label="Demo speed"
            className="min-h-10 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-2 text-[13px] font-medium text-[var(--text-primary)]"
            onChange={(event) => tour.setSpeed(Number(event.target.value) as DemoTourSpeed)}
            value={tour.speed}
          >
            {demoTourSpeeds.map((speed) => <option key={speed} value={speed}>{speed}x</option>)}
          </select>
        </label>
      </div>
      <p className="mt-3 text-[12px] leading-5 text-[var(--text-secondary)]">
        Viewing prepared local demo data. This tour does not run agents or send anything.
      </p>
    </aside>
  );
}

export function DemoTourProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [activeStep, setActiveStep] = useState(0);
  const [isReady, setIsReady] = useState(false);
  const [speed, setSpeed] = useState<DemoTourSpeed>(1);
  const [status, setStatus] = useState<PlaybackStatus>("idle");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const stored = window.sessionStorage.getItem(demoTourStorageKey);
      if (stored) {
        try {
          const parsed = JSON.parse(stored) as StoredDemoTour;
          if (typeof parsed.activeStep === "number") setActiveStep(clampStep(parsed.activeStep));
          if (isDemoTourSpeed(parsed.speed)) setSpeed(parsed.speed);
          if (isPlaybackStatus(parsed.status)) setStatus(parsed.status);
        } catch {
          window.sessionStorage.removeItem(demoTourStorageKey);
        }
      }
      setIsReady(true);
    }, 0);

    return () => window.clearTimeout(timer);
  }, []);

  const saveTour = useCallback((nextActiveStep: number, nextSpeed: DemoTourSpeed, nextStatus: PlaybackStatus) => {
    window.sessionStorage.setItem(
      demoTourStorageKey,
      JSON.stringify({ activeStep: nextActiveStep, speed: nextSpeed, status: nextStatus }),
    );
  }, []);

  const navigateToStep = useCallback((index: number, nextStatus: PlaybackStatus) => {
    const safeIndex = clampStep(index);
    saveTour(safeIndex, speed, nextStatus);
    setActiveStep(safeIndex);
    setStatus(nextStatus);
    router.push(demoTourSteps[safeIndex].href);
  }, [router, saveTour, speed]);

  const start = useCallback(() => navigateToStep(0, "playing"), [navigateToStep]);
  const restart = useCallback(() => navigateToStep(0, "playing"), [navigateToStep]);
  const goToStep = useCallback((index: number) => navigateToStep(index, "paused"), [navigateToStep]);
  const pause = useCallback(() => {
    saveTour(activeStep, speed, "paused");
    setStatus("paused");
  }, [activeStep, saveTour, speed]);
  const resume = useCallback(() => {
    saveTour(activeStep, speed, "playing");
    setStatus("playing");
  }, [activeStep, saveTour, speed]);
  const setPlaybackSpeed = useCallback((nextSpeed: DemoTourSpeed) => {
    saveTour(activeStep, nextSpeed, status);
    setSpeed(nextSpeed);
  }, [activeStep, saveTour, status]);
  const end = useCallback(() => {
    setActiveStep(0);
    setStatus("idle");
    window.sessionStorage.removeItem(demoTourStorageKey);
    router.push("/tour");
  }, [router]);
  const previous = useCallback(() => {
    if (activeStep > 0) navigateToStep(activeStep - 1, "paused");
  }, [activeStep, navigateToStep]);
  const next = useCallback(() => {
    const nextStep = nextDemoTourStep(activeStep);
    if (nextStep === null) {
      saveTour(activeStep, speed, "complete");
      setStatus("complete");
      return;
    }
    navigateToStep(nextStep, "paused");
  }, [activeStep, navigateToStep, saveTour, speed]);

  useEffect(() => {
    if (!isReady || status !== "playing") return;

    const timer = window.setTimeout(() => {
      const nextStep = nextDemoTourStep(activeStep);
      if (nextStep === null) {
        saveTour(activeStep, speed, "complete");
        setStatus("complete");
        return;
      }
      navigateToStep(nextStep, "playing");
    }, Math.round(demoTourStepDurationMs / speed));

    return () => window.clearTimeout(timer);
  }, [activeStep, isReady, navigateToStep, saveTour, speed, status]);

  useEffect(() => {
    const focused = document.querySelectorAll<HTMLElement>("[data-demo-focus].demo-tour-focus");
    focused.forEach((element) => element.classList.remove("demo-tour-focus"));

    if (!isReady || status === "idle") return;

    const timer = window.setTimeout(() => {
      const target = document.querySelector<HTMLElement>(`[data-demo-focus="${demoTourSteps[activeStep].focusId}"]`);
      if (!target) return;
      target.classList.add("demo-tour-focus");
      target.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 180);

    return () => window.clearTimeout(timer);
  }, [activeStep, isReady, pathname, status]);

  const value = useMemo<DemoTourContextValue>(() => ({
    activeStep,
    end,
    goToStep,
    isReady,
    next,
    pause,
    previous,
    restart,
    resume,
    setSpeed: setPlaybackSpeed,
    speed,
    start,
    status,
  }), [activeStep, end, goToStep, isReady, next, pause, previous, restart, resume, setPlaybackSpeed, speed, start, status]);

  return (
    <DemoTourContext.Provider value={value}>
      {children}
      <DemoTourPlaybackDock />
    </DemoTourContext.Provider>
  );
}

export function useDemoTour(): DemoTourContextValue {
  const context = useContext(DemoTourContext);
  if (!context) throw new Error("useDemoTour must be used inside DemoTourProvider");
  return context;
}
