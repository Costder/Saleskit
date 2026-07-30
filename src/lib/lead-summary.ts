import type { LeadStage } from "./types";

export type LeadSummary = {
  addedLabel: string;
  company: string;
  companyDomain: string | null;
  contact: string;
  id: string;
  notesCount: number;
  roleTitle: string;
  roleTrack: "fde" | "other" | "sales_eng" | "swe";
  source: "csv" | "email_alert" | "hn" | "inbound" | "manual" | "referral" | "x";
  stage: LeadStage;
};
