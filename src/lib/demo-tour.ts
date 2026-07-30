export type DemoTourStep = {
  focusId: string;
  href: string;
  label: string;
  presenterCue: string;
  systemDoes: string;
  title: string;
  youDo: string;
  yourControl: string;
};

export const demoTourSteps: readonly DemoTourStep[] = [
  {
    focusId: "target-and-fit",
    href: "/ideal-customer?lead=10000000-0000-4000-8000-000000000001",
    label: "Target and fit",
    presenterCue: "Start with focus: JobPilot helps you pursue the people and companies where your work can matter.",
    systemDoes: "Checks a saved lead against your ideal profile, your proof, and available evidence. It returns a cited fit score, likely problems, offer positioning, and questions to ask.",
    title: "Choose the right targets",
    youDo: "Save the kind of founder and company you want, then add the problems you solve and proof you can honestly show.",
    yourControl: "You decide what a good opportunity looks like. A fit check never changes a pipeline stage or sends a message.",
  },
  {
    focusId: "inbound-opportunity",
    href: "/inbox",
    label: "Offers and replies",
    presenterCue: "Show that referrals, recruiter messages, and offers get the same careful treatment as outbound leads.",
    systemDoes: "Stores one incoming message, prepares a cited reply and close plan, asks call questions, and runs a quality check before the plan is shown.",
    title: "Capture an inbound opportunity",
    youDo: "Paste the message and the facts you know. Review the prepared plan when it is ready.",
    yourControl: "You decide whether to reply, book time, or accept an offer. JobPilot never does those things by itself.",
  },
  {
    focusId: "pipeline",
    href: "/pipeline?q=Demo%20fixture",
    label: "Demo pipeline",
    presenterCue: "Then show a clean, local pipeline view before opening the prepared opportunity record.",
    systemDoes: "Keeps the opportunity, contacts, research, approved drafts, notes, and outcomes in one local pipeline.",
    title: "Open a prepared opportunity",
    youDo: "Search for the clearly labeled demo fixture, then use the lead page as the working record for that relationship.",
    yourControl: "You choose what enters the pipeline and when its stage changes. The record stays local to this system.",
  },
  {
    focusId: "lead-research",
    href: "/leads/10000000-0000-4000-8000-000000000001",
    label: "Reviewed lead",
    presenterCue: "Now show the working record: evidence first, a second check before saving, and an explicit human send gate.",
    systemDoes: "Collects research, deterministic quality checks, ideal-customer fit, an approved draft, and the questions needed for the next human conversation.",
    title: "Research and qualify before outreach",
    youDo: "Read the saved company and opportunity packet before deciding what to do.",
    yourControl: "JobPilot can prepare work but cannot apply, send, call, schedule, or accept anything. Manager QA and deterministic checks protect the record before you see a recommendation.",
  },
  {
    focusId: "relationship-queue",
    href: "/aftercare",
    label: "Relationship care",
    presenterCue: "Then show the second working record: the relationship does not end when the offer is won.",
    systemDoes: "Turns an approved aftercare plan into local, dated work with proof, blocker handling, and recurring quarterly check-ins.",
    title: "Protect the relationship after the win",
    youDo: "Open the Northstar demo fixture, then record the proof or a real blocker for the next relationship task.",
    yourControl: "You own the relationship. The system prepares the context; you make the human judgment and take the real-world action.",
  },
  {
    focusId: "agent-controls",
    href: "/command-center",
    label: "Agent controls",
    presenterCue: "This is the Day 0 moment: a signed offer is the start of a relationship, not the end of the workflow.",
    systemDoes: "Shows bounded agent actions, Manager checks, and the local queue without triggering a run during the demo.",
    title: "Show the bounded agent controls",
    youDo: "Narrate the small-batch workflow and point out that prepared artifacts are saved before the demo begins.",
    yourControl: "JobPilot does not represent you, send follow-ups, or promise outcomes. It gives you a prepared plan and leaves the relationship in your hands.",
  },
  {
    focusId: "reports",
    href: "/stats",
    label: "Reports",
    presenterCue: "Close the demo with the proof layer: every agent run has a trace, and you can see where time and tokens went.",
    systemDoes: "Tracks model, provider, prompt size, input and output tokens when available, latency, cost source, quality trends, and budget signals.",
    title: "Learn what is working",
    youDo: "Use the reports to compare effort, review agent quality, and decide where to spend your next hour.",
    yourControl: "You choose the tradeoff between speed, cost, and judgment. Telemetry is there to make that choice visible, not to hide it.",
  },
];

export const demoTourSpeeds = [1, 1.5, 2] as const;

export type DemoTourSpeed = (typeof demoTourSpeeds)[number];

export const demoTourStepDurationMs = 6_000;

export function nextDemoTourStep(index: number): number | null {
  const next = index + 1;
  return next < demoTourSteps.length ? next : null;
}
