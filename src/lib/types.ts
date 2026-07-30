export const leadStages = [
  "prospect",
  "qualified",
  "in_sequence",
  "replied",
  "meeting_booked",
  "discovery_done",
  "negotiating",
  "closed_won",
  "closed_lost",
  "nurture",
] as const;

export type LeadStage = (typeof leadStages)[number];

export type QualificationKey = "pain" | "buyer" | "fit" | "timing";

export type QualificationSignal = {
  value: boolean;
  note: string;
};

export type Qualification = Record<QualificationKey, QualificationSignal>;

export type LeadPipelineState = {
  id: string;
  stage: LeadStage;
  score: number | null;
  qualification: Qualification;
  sequenceStep: number;
  reviveCount: number;
  nextTouchDate: string | null;
  reviveAt: string | null;
};

export type PipelineEventType =
  | "resume_click"
  | "reply_detected"
  | "call_booked"
  | "stage_change"
  | "note_added";

export type PipelineEvent = {
  leadId: string;
  type: PipelineEventType;
  occurredAt: string;
  metadata: Record<string, unknown>;
};
