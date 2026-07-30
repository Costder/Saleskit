import type { LeadStage } from "./types";

export type StatTrend = "up" | "down" | "neutral";

export type StatMetric = {
  label: string;
  value: string;
  trend: string;
  trendDirection: StatTrend;
  icon: "file" | "calendar" | "reply" | "offer" | "rate";
};

export type LeadSummary = {
  id: string;
  company: string;
  companyDomain: string | null;
  roleTitle: string;
  contact: string;
  stage: LeadStage;
  addedLabel: string;
  notesCount: number;
};

export type ActivityItem = {
  id: string;
  type:
    | "call_booked"
    | "escalation"
    | "lead_ingested"
    | "reply_detected"
    | "resume_click"
    | "touch_sent";
  title: string;
  time: string;
};

export type AgentStatus = "error" | "escalation" | "offline" | "online" | "working";

export type AgentProfile = {
  name: string;
  role: string;
  tier: "director" | "manager" | "worker";
  status: AgentStatus;
};

export type DraftReview = {
  subject: string;
  body: string;
  makerModel: string;
  reviewerVerdict: string;
  reworkCount: number;
};

export const stats: StatMetric[] = [
  {
    label: "Applications",
    value: "128",
    trend: "18% vs last 7 days",
    trendDirection: "up",
    icon: "file",
  },
  {
    label: "Interviews",
    value: "23",
    trend: "21% vs last 7 days",
    trendDirection: "up",
    icon: "calendar",
  },
  {
    label: "Replies",
    value: "9",
    trend: "29% vs last 7 days",
    trendDirection: "up",
    icon: "reply",
  },
  {
    label: "Offers",
    value: "2",
    trend: "100% vs last 7 days",
    trendDirection: "up",
    icon: "offer",
  },
  {
    label: "Response rate",
    value: "7.0%",
    trend: "1.4pp vs last 7 days",
    trendDirection: "up",
    icon: "rate",
  },
];

export const leads: LeadSummary[] = [
  {
    id: "2d4b3a3e-26b3-4a8b-9f7c-2b7f6d6a9a01",
    company: "Notion",
    companyDomain: "notion.so",
    roleTitle: "Product engineer",
    contact: "Hiring team",
    stage: "prospect",
    addedLabel: "Added 2h ago",
    notesCount: 0,
  },
  {
    id: "570d1d7b-bad4-4b31-a17f-74453bb57954",
    company: "Ramp",
    companyDomain: "ramp.com",
    roleTitle: "Revenue operations manager",
    contact: "Founder office",
    stage: "prospect",
    addedLabel: "Added 5h ago",
    notesCount: 0,
  },
  {
    id: "4e1a7f13-2df6-47eb-a15a-bcc46ba4c81d",
    company: "Linear",
    companyDomain: "linear.app",
    roleTitle: "Product engineer",
    contact: "Platform lead",
    stage: "qualified",
    addedLabel: "Added 1d ago",
    notesCount: 1,
  },
  {
    id: "8fcd6268-8fd6-4e7b-8772-1b9a102c3b46",
    company: "OpenAI",
    companyDomain: "openai.com",
    roleTitle: "Forward deployed engineer",
    contact: "Startup partnerships",
    stage: "in_sequence",
    addedLabel: "Step 1 today",
    notesCount: 1,
  },
  {
    id: "2fded584-2da4-4cf5-8a06-8cc12f7cd63d",
    company: "Stripe",
    companyDomain: "stripe.com",
    roleTitle: "Solutions engineer",
    contact: "Platform GTM",
    stage: "in_sequence",
    addedLabel: "Step 2 due",
    notesCount: 0,
  },
  {
    id: "3b38f15c-7f4e-485a-8d4c-9bdfc68f55f4",
    company: "Databricks",
    companyDomain: "databricks.com",
    roleTitle: "Analytics engineer",
    contact: "Recruiter",
    stage: "replied",
    addedLabel: "2h ago",
    notesCount: 2,
  },
  {
    id: "7c847820-3928-4b7f-b2df-ccafc9e3292b",
    company: "HubSpot",
    companyDomain: "hubspot.com",
    roleTitle: "Associate product manager",
    contact: "AI product team",
    stage: "replied",
    addedLabel: "Yesterday",
    notesCount: 1,
  },
  {
    id: "94d68d1f-68ed-4f70-94f4-b03379189447",
    company: "Pinterest",
    companyDomain: "pinterest.com",
    roleTitle: "Data scientist",
    contact: "Hiring manager",
    stage: "meeting_booked",
    addedLabel: "Tomorrow 10:00 AM",
    notesCount: 0,
  },
  {
    id: "62e49864-8772-4b9a-b2dd-c1ab4c0efe42",
    company: "Airbnb",
    companyDomain: "airbnb.com",
    roleTitle: "Product manager",
    contact: "Recruiting",
    stage: "discovery_done",
    addedLabel: "May 14",
    notesCount: 0,
  },
  {
    id: "d370d655-8f1f-4c25-a4c7-f4aac4073ac6",
    company: "Anthropic",
    companyDomain: "anthropic.com",
    roleTitle: "Product manager",
    contact: "Applied AI",
    stage: "closed_won",
    addedLabel: "May 12",
    notesCount: 0,
  },
];

export const activity: ActivityItem[] = [
  {
    id: "a1",
    type: "reply_detected",
    title: "Reply detected from Databricks contact",
    time: "2m ago",
  },
  {
    id: "a2",
    type: "call_booked",
    title: "Interview scheduled with Pinterest",
    time: "15m ago",
  },
  {
    id: "a3",
    type: "touch_sent",
    title: "Follow-up draft ready for Airbnb contact",
    time: "42m ago",
  },
  {
    id: "a4",
    type: "lead_ingested",
    title: "New job match found from HN Who is Hiring",
    time: "1h ago",
  },
];

export const agents: AgentProfile[] = [
  {
    name: "Orion",
    role: "Operating director",
    tier: "director",
    status: "online",
  },
  {
    name: "Echo",
    role: "Pipeline manager",
    tier: "manager",
    status: "working",
  },
  {
    name: "Scribe",
    role: "Draft worker",
    tier: "worker",
    status: "online",
  },
  {
    name: "Atlas",
    role: "Scoring worker",
    tier: "worker",
    status: "online",
  },
  {
    name: "Scout",
    role: "Ingest worker",
    tier: "worker",
    status: "working",
  },
  {
    name: "Quill",
    role: "Notes worker",
    tier: "worker",
    status: "online",
  },
  {
    name: "Ledger",
    role: "Budget worker",
    tier: "worker",
    status: "online",
  },
];

export const draftReview: DraftReview = {
  subject: "agent evals for your next platform hire",
  body: "I noticed your team is hiring around agent infrastructure, and the role reads like it needs someone who can turn messy workflow risk into shippable tooling. One idea: make eval visibility part of the sales engineering demo, not a hidden backend metric.\n\nI built production-style agent tooling with permissions, payments, and test coverage in the loop. Worth comparing notes for 15 minutes Tue 10:30 AM or Wed 2:00 PM?",
  makerModel: "worker tier",
  reviewerVerdict: "pass",
  reworkCount: 0,
};
