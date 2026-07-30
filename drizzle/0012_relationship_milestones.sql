ALTER TYPE "public"."event_type" ADD VALUE IF NOT EXISTS 'relationship_milestone_updated';--> statement-breakpoint
CREATE TYPE "public"."relationship_milestone_status" AS ENUM('open', 'completed', 'blocked', 'skipped');--> statement-breakpoint
CREATE TABLE "relationship_milestones" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "lead_id" uuid NOT NULL,
  "source_task_id" uuid NOT NULL,
  "plan_version" integer DEFAULT 1 NOT NULL,
  "day_offset" integer NOT NULL,
  "due_date" date NOT NULL,
  "relationship_target" text NOT NULL,
  "owner" text DEFAULT 'You' NOT NULL,
  "title" text NOT NULL,
  "next_action" text NOT NULL,
  "success_criteria" text NOT NULL,
  "evidence_to_record" text NOT NULL,
  "status" "relationship_milestone_status" DEFAULT 'open' NOT NULL,
  "completion_evidence" text,
  "blocked_reason" text,
  "completed_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "relationship_milestones" ADD CONSTRAINT "relationship_milestones_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "relationship_milestones" ADD CONSTRAINT "relationship_milestones_source_task_id_tasks_id_fk" FOREIGN KEY ("source_task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "relationship_milestones_lead_plan_day_unique_idx" ON "relationship_milestones" USING btree ("lead_id", "plan_version", "day_offset");--> statement-breakpoint
CREATE INDEX "relationship_milestones_status_due_date_idx" ON "relationship_milestones" USING btree ("status", "due_date");--> statement-breakpoint
CREATE INDEX "relationship_milestones_lead_due_date_idx" ON "relationship_milestones" USING btree ("lead_id", "due_date");
