import { sql } from "drizzle-orm";
import type { CostSource, UsageSource } from "@/lib/usage-analysis";
import type { InboundTriage } from "@/lib/inbound";
import type { IcpEvaluation, IcpProfileSnapshot } from "@/lib/icp";
import {
  boolean,
  date,
  integer,
  index,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const leadStageEnum = pgEnum("lead_stage", [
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
]);

export const roleTrackEnum = pgEnum("role_track", [
  "swe",
  "fde",
  "sales_eng",
  "other",
]);

export const locationTypeEnum = pgEnum("location_type", [
  "remote",
  "phoenix",
  "hybrid",
  "other",
]);

export const leadSourceEnum = pgEnum("lead_source", [
  "hn",
  "email_alert",
  "inbound",
  "manual",
  "csv",
  "x",
  "referral",
]);

export const touchChannelEnum = pgEnum("touch_channel", [
  "email",
  "x_dm",
  "x_comment",
  "linkedin",
  "portal_application",
  "call",
  "other",
]);

export const touchDirectionEnum = pgEnum("touch_direction", [
  "outbound",
  "inbound",
]);

export const draftStatusEnum = pgEnum("draft_status", [
  "pending_review",
  "approved",
  "discarded",
  "sent",
]);

export const eventTypeEnum = pgEnum("event_type", [
  "resume_click",
  "reply_detected",
  "call_booked",
  "stage_change",
  "note_added",
  "relationship_milestone_updated",
]);

export const noteAuthorEnum = pgEnum("note_author", ["user", "agent"]);

export const relationshipMilestoneStatusEnum = pgEnum("relationship_milestone_status", [
  "open",
  "completed",
  "blocked",
  "skipped",
]);

export const noteKindEnum = pgEnum("note_kind", [
  "general",
  "company_research",
  "research_quality",
  "inbound_packet",
  "inbound_response",
  "inbound_quality",
  "pre_call",
  "post_call",
  "ai_watchout",
  "aftercare",
]);

export const taskTypeEnum = pgEnum("task_type", [
  "research",
  "inbound_triage",
  "icp_evaluate",
  "score",
  "draft",
  "brief",
  "aftercare",
  "parse_email",
  "watchout_note",
  "weekly_review",
  "golden_eval",
]);

export const taskStatusEnum = pgEnum("task_status", [
  "queued",
  "assigned",
  "produced",
  "in_review",
  "rework",
  "approved",
  "escalated",
  "resolved",
  "failed",
  "human_flagged",
]);

export const tierEnum = pgEnum("tier", ["worker", "manager", "director"]);

export const reviewVerdictEnum = pgEnum("review_verdict", [
  "pass",
  "rework",
  "reject",
  "escalate",
]);

export const reviewerTierEnum = pgEnum("reviewer_tier", [
  "manager",
  "director",
  "human",
]);

export const runStatusEnum = pgEnum("run_status", [
  "running",
  "success",
  "failed",
]);

export const inboundKindEnum = pgEnum("inbound_kind", [
  "recruiter_intro",
  "referral",
  "interview_request",
  "offer",
  "client_inquiry",
  "other",
]);

export const inboundStatusEnum = pgEnum("inbound_status", [
  "new",
  "ready",
  "waiting",
  "accepted",
  "declined",
]);

export type QualificationSignal = {
  value: boolean;
  note: string;
};

export type LeadQualification = {
  pain: QualificationSignal;
  buyer: QualificationSignal;
  fit: QualificationSignal;
  timing: QualificationSignal;
};

export type TaskMandate = {
  objective: string;
  inputRefs: string[];
  outputSchemaId: string;
  rubricId: string;
  tokenBudget: number;
};

export type ReviewRubricScores = Record<string, { pass: boolean; reason: string }>;

export type SettingsModelChoices = {
  director: string;
  manager: string;
  workers: string[];
};

export type LlmProviderSetting = "codex_local" | "openai" | "openrouter";

export type SettingsSequenceDayOffsets = {
  step1: number;
  step2: number;
  step3: number;
  step4: number;
};

export type GmailLabelFilters = {
  alertSenders: string[];
  replySearchQueries: string[];
};

export type DailyDigestQueueSummary = {
  approved: number;
  attention: number;
  pendingDrafts: number;
  queued: number;
};

const auditColumns = () => ({
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const leads = pgTable(
  "leads",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    company: text("company").notNull(),
    companyDomain: text("company_domain"),
    contactName: text("contact_name"),
    contactRole: text("contact_role"),
    contactEmail: text("contact_email"),
    contactXHandle: text("contact_x_handle"),
    contactLinkedinUrl: text("contact_linkedin_url"),
    roleTitle: text("role_title").notNull(),
    roleTrack: roleTrackEnum("role_track").notNull().default("other"),
    locationType: locationTypeEnum("location_type").notNull().default("other"),
    source: leadSourceEnum("source").notNull(),
    sourceUrl: text("source_url").notNull(),
    sourceRef: text("source_ref").notNull(),
    stage: leadStageEnum("stage").notNull().default("prospect"),
    stageChangedAt: timestamp("stage_changed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    score: integer("score"),
    scoreRationale: text("score_rationale"),
    qualification: jsonb("qualification").$type<LeadQualification>(),
    nextTouchDate: date("next_touch_date", { mode: "date" }),
    sequenceStep: integer("sequence_step").notNull().default(0),
    reviveAt: date("revive_at", { mode: "date" }),
    reviveCount: integer("revive_count").notNull().default(0),
    compNote: text("comp_note"),
    officialApplyUrl: text("official_apply_url"),
    appliedViaPortal: boolean("applied_via_portal").notNull().default(false),
    ...auditColumns(),
  },
  (table) => [
    index("leads_stage_idx").on(table.stage),
    index("leads_next_touch_date_idx").on(table.nextTouchDate),
    uniqueIndex("leads_source_source_ref_idx").on(table.source, table.sourceRef),
  ]
);

export const touches = pgTable("touches", {
  id: uuid("id").defaultRandom().primaryKey(),
  leadId: uuid("lead_id")
    .notNull()
    .references(() => leads.id, { onDelete: "cascade" }),
  channel: touchChannelEnum("channel").notNull(),
  direction: touchDirectionEnum("direction").notNull(),
  templateKey: text("template_key"),
  subject: text("subject"),
  bodyFinal: text("body_final").notNull(),
  sentAt: timestamp("sent_at", { withTimezone: true }).notNull(),
  ...auditColumns(),
});

export const events = pgTable(
  "events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    type: eventTypeEnum("type").notNull(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    ...auditColumns(),
  },
  (table) => [index("events_lead_id_occurred_at_idx").on(table.leadId, table.occurredAt)]
);

export const notes = pgTable(
  "notes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    author: noteAuthorEnum("author").notNull(),
    kind: noteKindEnum("kind").notNull(),
    body: text("body").notNull(),
    ...auditColumns(),
  },
  (table) => [
    uniqueIndex("notes_agent_ai_watchout_unique_idx")
      .on(table.leadId)
      .where(sql`${table.author} = 'agent' and ${table.kind} = 'ai_watchout'`),
  ],
);

export const inboundIntakes = pgTable(
  "inbound_intakes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    kind: inboundKindEnum("kind").notNull().default("other"),
    status: inboundStatusEnum("status").notNull().default("new"),
    senderName: text("sender_name"),
    senderEmail: text("sender_email"),
    subject: text("subject").notNull(),
    rawBody: text("raw_body").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),
    responseDeadlineAt: timestamp("response_deadline_at", { withTimezone: true }),
    triage: jsonb("triage").$type<InboundTriage>(),
    qualityScore: integer("quality_score"),
    managerVerdict: reviewVerdictEnum("manager_verdict"),
    triagedAt: timestamp("triaged_at", { withTimezone: true }),
    ...auditColumns(),
  },
  (table) => [
    index("inbound_intakes_status_received_at_idx").on(table.status, table.receivedAt),
    index("inbound_intakes_lead_id_idx").on(table.leadId),
  ],
);

export const icpProfiles = pgTable(
  "icp_profiles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull().default("My ideal customer"),
    profileText: text("profile_text").notNull(),
    problemsText: text("problems_text").notNull().default(""),
    solutionsText: text("solutions_text").notNull().default(""),
    proofText: text("proof_text").notNull().default(""),
    isActive: boolean("is_active").notNull().default(true),
    ...auditColumns(),
  },
  (table) => [index("icp_profiles_active_updated_at_idx").on(table.isActive, table.updatedAt)],
);

export const icpEvaluations = pgTable(
  "icp_evaluations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => icpProfiles.id, { onDelete: "cascade" }),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    profileSnapshot: jsonb("profile_snapshot").$type<IcpProfileSnapshot>().notNull(),
    evaluation: jsonb("evaluation").$type<IcpEvaluation>().notNull(),
    qualityScore: integer("quality_score").notNull(),
    managerVerdict: reviewVerdictEnum("manager_verdict").notNull(),
    evaluatedAt: timestamp("evaluated_at", { withTimezone: true }).notNull(),
    ...auditColumns(),
  },
  (table) => [
    index("icp_evaluations_profile_lead_evaluated_at_idx").on(
      table.profileId,
      table.leadId,
      table.evaluatedAt,
    ),
    index("icp_evaluations_lead_evaluated_at_idx").on(table.leadId, table.evaluatedAt),
  ],
);

export const tasks = pgTable("tasks", {
  id: uuid("id").defaultRandom().primaryKey(),
  leadId: uuid("lead_id").references(() => leads.id, { onDelete: "cascade" }),
  type: taskTypeEnum("type").notNull(),
  status: taskStatusEnum("status").notNull().default("queued"),
  reworkCount: integer("rework_count").notNull().default(0),
  mandate: jsonb("mandate").$type<TaskMandate>().notNull(),
  outputRef: text("output_ref"),
  priority: integer("priority").notNull().default(0),
  assignedTier: tierEnum("assigned_tier").notNull(),
  ...auditColumns(),
});

export const relationshipMilestones = pgTable(
  "relationship_milestones",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    sourceTaskId: uuid("source_task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    planVersion: integer("plan_version").notNull().default(1),
    dayOffset: integer("day_offset").notNull(),
    dueDate: date("due_date", { mode: "date" }).notNull(),
    relationshipTarget: text("relationship_target").notNull(),
    owner: text("owner").notNull().default("You"),
    title: text("title").notNull(),
    nextAction: text("next_action").notNull(),
    successCriteria: text("success_criteria").notNull(),
    evidenceToRecord: text("evidence_to_record").notNull(),
    status: relationshipMilestoneStatusEnum("status").notNull().default("open"),
    completionEvidence: text("completion_evidence"),
    blockedReason: text("blocked_reason"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    ...auditColumns(),
  },
  (table) => [
    uniqueIndex("relationship_milestones_lead_plan_day_unique_idx").on(
      table.leadId,
      table.planVersion,
      table.dayOffset,
    ),
    index("relationship_milestones_status_due_date_idx").on(table.status, table.dueDate),
    index("relationship_milestones_lead_due_date_idx").on(table.leadId, table.dueDate),
  ],
);

export const agentRuns = pgTable(
  "agent_runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    job: text("job").notNull(),
    taskId: uuid("task_id").references(() => tasks.id, { onDelete: "set null" }),
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "set null" }),
    tier: tierEnum("tier").notNull(),
    model: text("model").notNull(),
    provider: text("provider").notNull().default("openrouter"),
    promptTokens: integer("prompt_tokens").notNull().default(0),
    completionTokens: integer("completion_tokens").notNull().default(0),
    promptChars: integer("prompt_chars").notNull().default(0),
    maxOutputTokens: integer("max_output_tokens").notNull().default(0),
    usageSource: text("usage_source").$type<UsageSource>().notNull().default("unknown"),
    costSource: text("cost_source").$type<CostSource>().notNull().default("unknown"),
    costUsd: numeric("cost_usd", { precision: 10, scale: 6 }).notNull().default("0"),
    latencyMs: integer("latency_ms").notNull().default(0),
    status: runStatusEnum("status").notNull().default("running"),
    error: text("error"),
    ...auditColumns(),
  },
  (table) => [
    index("agent_runs_created_at_idx").on(table.createdAt),
    index("agent_runs_provider_model_created_at_idx").on(
      table.provider,
      table.model,
      table.createdAt,
    ),
  ]
);

export const drafts = pgTable(
  "drafts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    sequenceStep: integer("sequence_step").notNull(),
    channel: touchChannelEnum("channel").notNull(),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    status: draftStatusEnum("status").notNull().default("pending_review"),
    model: text("model").notNull(),
    agentRunId: uuid("agent_run_id")
      .notNull()
      .references(() => agentRuns.id, { onDelete: "cascade" }),
    ...auditColumns(),
  },
  (table) => [
    uniqueIndex("drafts_lead_sequence_step_unique_idx").on(
      table.leadId,
      table.sequenceStep,
    ),
  ],
);

export const briefs = pgTable("briefs", {
  id: uuid("id").defaultRandom().primaryKey(),
  leadId: uuid("lead_id")
    .notNull()
    .references(() => leads.id, { onDelete: "cascade" })
    .unique(),
  bodyMd: text("body_md").notNull(),
  sources: jsonb("sources").$type<string[]>().notNull(),
  generatedAt: timestamp("generated_at", { withTimezone: true }).notNull(),
  stale: boolean("stale").notNull().default(false),
  ...auditColumns(),
});

export const reviews = pgTable("reviews", {
  id: uuid("id").defaultRandom().primaryKey(),
  taskId: uuid("task_id")
    .notNull()
    .references(() => tasks.id, { onDelete: "cascade" }),
  reviewerTier: reviewerTierEnum("reviewer_tier").notNull(),
  verdict: reviewVerdictEnum("verdict").notNull(),
  rubricScores: jsonb("rubric_scores").$type<ReviewRubricScores>().notNull(),
  fixInstructions: text("fix_instructions"),
  agentRunId: uuid("agent_run_id").references(() => agentRuns.id, {
    onDelete: "set null",
  }),
  ...auditColumns(),
});

export const jobRuns = pgTable("job_runs", {
  id: uuid("id").defaultRandom().primaryKey(),
  job: text("job").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  status: runStatusEnum("status").notNull().default("running"),
  error: text("error"),
  itemsProcessed: integer("items_processed").notNull().default(0),
  ...auditColumns(),
});

export const dailyDigests = pgTable("daily_digests", {
  id: uuid("id").defaultRandom().primaryKey(),
  digestDate: date("digest_date", { mode: "date" }).notNull().unique(),
  narrative: text("narrative").notNull(),
  queueSummary: jsonb("queue_summary").$type<DailyDigestQueueSummary>().notNull(),
  generatedAt: timestamp("generated_at", { withTimezone: true }).notNull(),
  ...auditColumns(),
});

export type SystemArtifactPayload = Record<string, unknown>;

export const systemArtifactKindEnum = pgEnum("system_artifact_kind", [
  "director_report",
  "golden_eval",
]);

export const systemArtifacts = pgTable(
  "system_artifacts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    kind: systemArtifactKindEnum("kind").notNull(),
    periodStart: date("period_start", { mode: "date" }).notNull(),
    periodEnd: date("period_end", { mode: "date" }).notNull(),
    payload: jsonb("payload").$type<SystemArtifactPayload>().notNull(),
    taskId: uuid("task_id").references(() => tasks.id, { onDelete: "set null" }),
    ...auditColumns(),
  },
  (table) => [
    uniqueIndex("system_artifacts_kind_period_unique_idx").on(
      table.kind,
      table.periodStart,
      table.periodEnd,
    ),
  ],
);

export const settings = pgTable("settings", {
  id: uuid("id").defaultRandom().primaryKey(),
  weeklyQuotaTarget: integer("weekly_quota_target").notNull(),
  sequenceDayOffsets: jsonb("sequence_day_offsets")
    .$type<SettingsSequenceDayOffsets>()
    .notNull(),
  modelChoices: jsonb("model_choices").$type<SettingsModelChoices>().notNull(),
  llmProvider: text("llm_provider").$type<LlmProviderSetting>().notNull().default("openrouter"),
  dailySendCap: integer("daily_send_cap").notNull().default(8),
  gmailLabelFilters: jsonb("gmail_label_filters")
    .$type<GmailLabelFilters>()
    .notNull(),
  ...auditColumns(),
});
