import type { LeadStage } from "./types";

export type StageTone =
  | "accent"
  | "danger"
  | "info"
  | "muted"
  | "success"
  | "warning";

export type StageDisplay = {
  label: string;
  tone: StageTone;
  order: number;
  group: "researching" | "outreach" | "replied" | "interview" | "offer" | "closed";
};

export const stageDisplay: Record<LeadStage, StageDisplay> = {
  prospect: {
    label: "Researching",
    tone: "info",
    order: 1,
    group: "researching",
  },
  qualified: {
    label: "Qualified",
    tone: "info",
    order: 2,
    group: "researching",
  },
  in_sequence: {
    label: "Outreach",
    tone: "accent",
    order: 3,
    group: "outreach",
  },
  replied: {
    label: "Replied",
    tone: "accent",
    order: 4,
    group: "replied",
  },
  meeting_booked: {
    label: "Call booked",
    tone: "success",
    order: 5,
    group: "interview",
  },
  discovery_done: {
    label: "Interviewed",
    tone: "success",
    order: 6,
    group: "interview",
  },
  negotiating: {
    label: "Negotiating",
    tone: "warning",
    order: 7,
    group: "interview",
  },
  closed_won: {
    label: "Won",
    tone: "success",
    order: 8,
    group: "offer",
  },
  closed_lost: {
    label: "Closed",
    tone: "muted",
    order: 9,
    group: "closed",
  },
  nurture: {
    label: "Nurture",
    tone: "muted",
    order: 10,
    group: "researching",
  },
};

export const kanbanGroups = [
  {
    id: "researching",
    title: "1. Research and qualify",
    stages: ["prospect", "qualified", "nurture"],
  },
  {
    id: "outreach",
    title: "2. Outreach",
    stages: ["in_sequence"],
  },
  {
    id: "replied",
    title: "3. Replied",
    stages: ["replied"],
  },
  {
    id: "interview",
    title: "4. Interview",
    stages: ["meeting_booked", "discovery_done", "negotiating"],
  },
  {
    id: "offer",
    title: "5. Offer",
    stages: ["closed_won"],
  },
] as const satisfies readonly {
  id: StageDisplay["group"];
  title: string;
  stages: readonly LeadStage[];
}[];
