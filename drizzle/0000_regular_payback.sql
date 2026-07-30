CREATE TYPE "public"."draft_status" AS ENUM('pending_review', 'approved', 'discarded', 'sent');--> statement-breakpoint
CREATE TYPE "public"."event_type" AS ENUM('resume_click', 'reply_detected', 'call_booked', 'stage_change', 'note_added');--> statement-breakpoint
CREATE TYPE "public"."lead_source" AS ENUM('hn', 'email_alert', 'manual', 'csv', 'x', 'referral');--> statement-breakpoint
CREATE TYPE "public"."lead_stage" AS ENUM('prospect', 'qualified', 'in_sequence', 'replied', 'meeting_booked', 'discovery_done', 'negotiating', 'closed_won', 'closed_lost', 'nurture');--> statement-breakpoint
CREATE TYPE "public"."location_type" AS ENUM('remote', 'phoenix', 'hybrid', 'other');--> statement-breakpoint
CREATE TYPE "public"."note_author" AS ENUM('user', 'agent');--> statement-breakpoint
CREATE TYPE "public"."note_kind" AS ENUM('general', 'pre_call', 'post_call', 'ai_watchout');--> statement-breakpoint
CREATE TYPE "public"."review_verdict" AS ENUM('pass', 'rework', 'reject', 'escalate');--> statement-breakpoint
CREATE TYPE "public"."reviewer_tier" AS ENUM('manager', 'director', 'human');--> statement-breakpoint
CREATE TYPE "public"."role_track" AS ENUM('swe', 'fde', 'sales_eng', 'other');--> statement-breakpoint
CREATE TYPE "public"."run_status" AS ENUM('running', 'success', 'failed');--> statement-breakpoint
CREATE TYPE "public"."task_status" AS ENUM('queued', 'assigned', 'produced', 'in_review', 'rework', 'approved', 'escalated', 'resolved', 'failed', 'human_flagged');--> statement-breakpoint
CREATE TYPE "public"."task_type" AS ENUM('score', 'draft', 'brief', 'parse_email', 'watchout_note', 'weekly_review', 'golden_eval');--> statement-breakpoint
CREATE TYPE "public"."tier" AS ENUM('worker', 'manager', 'director');--> statement-breakpoint
CREATE TYPE "public"."touch_channel" AS ENUM('email', 'x_dm', 'x_comment', 'linkedin', 'portal_application', 'call', 'other');--> statement-breakpoint
CREATE TYPE "public"."touch_direction" AS ENUM('outbound', 'inbound');--> statement-breakpoint
CREATE TABLE "agent_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job" text NOT NULL,
	"task_id" uuid,
	"lead_id" uuid,
	"tier" "tier" NOT NULL,
	"model" text NOT NULL,
	"prompt_tokens" integer DEFAULT 0 NOT NULL,
	"completion_tokens" integer DEFAULT 0 NOT NULL,
	"cost_usd" numeric(10, 6) DEFAULT '0' NOT NULL,
	"latency_ms" integer DEFAULT 0 NOT NULL,
	"status" "run_status" DEFAULT 'running' NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "briefs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lead_id" uuid NOT NULL,
	"body_md" text NOT NULL,
	"sources" jsonb NOT NULL,
	"generated_at" timestamp with time zone NOT NULL,
	"stale" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "briefs_lead_id_unique" UNIQUE("lead_id")
);
--> statement-breakpoint
CREATE TABLE "drafts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lead_id" uuid NOT NULL,
	"sequence_step" integer NOT NULL,
	"channel" "touch_channel" NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"status" "draft_status" DEFAULT 'pending_review' NOT NULL,
	"model" text NOT NULL,
	"agent_run_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lead_id" uuid NOT NULL,
	"type" "event_type" NOT NULL,
	"metadata" jsonb NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "job_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"status" "run_status" DEFAULT 'running' NOT NULL,
	"error" text,
	"items_processed" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "leads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company" text NOT NULL,
	"company_domain" text,
	"contact_name" text,
	"contact_role" text,
	"contact_email" text,
	"contact_x_handle" text,
	"contact_linkedin_url" text,
	"role_title" text NOT NULL,
	"role_track" "role_track" DEFAULT 'other' NOT NULL,
	"location_type" "location_type" DEFAULT 'other' NOT NULL,
	"source" "lead_source" NOT NULL,
	"source_url" text NOT NULL,
	"source_ref" text NOT NULL,
	"stage" "lead_stage" DEFAULT 'prospect' NOT NULL,
	"stage_changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"score" integer,
	"score_rationale" text,
	"qualification" jsonb,
	"next_touch_date" date,
	"sequence_step" integer DEFAULT 0 NOT NULL,
	"revive_at" date,
	"revive_count" integer DEFAULT 0 NOT NULL,
	"comp_note" text,
	"official_apply_url" text,
	"applied_via_portal" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lead_id" uuid NOT NULL,
	"author" "note_author" NOT NULL,
	"kind" "note_kind" NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_id" uuid NOT NULL,
	"reviewer_tier" "reviewer_tier" NOT NULL,
	"verdict" "review_verdict" NOT NULL,
	"rubric_scores" jsonb NOT NULL,
	"fix_instructions" text,
	"agent_run_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"weekly_quota_target" integer NOT NULL,
	"sequence_day_offsets" jsonb NOT NULL,
	"model_choices" jsonb NOT NULL,
	"daily_send_cap" integer DEFAULT 8 NOT NULL,
	"gmail_label_filters" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lead_id" uuid,
	"type" "task_type" NOT NULL,
	"status" "task_status" DEFAULT 'queued' NOT NULL,
	"rework_count" integer DEFAULT 0 NOT NULL,
	"mandate" jsonb NOT NULL,
	"output_ref" text,
	"priority" integer DEFAULT 0 NOT NULL,
	"assigned_tier" "tier" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "touches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lead_id" uuid NOT NULL,
	"channel" "touch_channel" NOT NULL,
	"direction" "touch_direction" NOT NULL,
	"template_key" text,
	"subject" text,
	"body_final" text NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "briefs" ADD CONSTRAINT "briefs_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drafts" ADD CONSTRAINT "drafts_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drafts" ADD CONSTRAINT "drafts_agent_run_id_agent_runs_id_fk" FOREIGN KEY ("agent_run_id") REFERENCES "public"."agent_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_agent_run_id_agent_runs_id_fk" FOREIGN KEY ("agent_run_id") REFERENCES "public"."agent_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "touches" ADD CONSTRAINT "touches_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_runs_created_at_idx" ON "agent_runs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "events_lead_id_occurred_at_idx" ON "events" USING btree ("lead_id","occurred_at");--> statement-breakpoint
CREATE INDEX "leads_stage_idx" ON "leads" USING btree ("stage");--> statement-breakpoint
CREATE INDEX "leads_next_touch_date_idx" ON "leads" USING btree ("next_touch_date");--> statement-breakpoint
CREATE UNIQUE INDEX "leads_source_source_ref_idx" ON "leads" USING btree ("source","source_ref");