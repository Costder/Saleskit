ALTER TYPE "public"."lead_source" ADD VALUE IF NOT EXISTS 'inbound';--> statement-breakpoint
ALTER TYPE "public"."note_kind" ADD VALUE IF NOT EXISTS 'inbound_packet';--> statement-breakpoint
ALTER TYPE "public"."note_kind" ADD VALUE IF NOT EXISTS 'inbound_response';--> statement-breakpoint
ALTER TYPE "public"."note_kind" ADD VALUE IF NOT EXISTS 'inbound_quality';--> statement-breakpoint
ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'inbound_triage';--> statement-breakpoint
CREATE TYPE "public"."inbound_kind" AS ENUM('recruiter_intro', 'referral', 'interview_request', 'offer', 'client_inquiry', 'other');--> statement-breakpoint
CREATE TYPE "public"."inbound_status" AS ENUM('new', 'ready', 'waiting', 'accepted', 'declined');--> statement-breakpoint
CREATE TABLE "inbound_intakes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "lead_id" uuid NOT NULL,
  "kind" "inbound_kind" DEFAULT 'other' NOT NULL,
  "status" "inbound_status" DEFAULT 'new' NOT NULL,
  "sender_name" text,
  "sender_email" text,
  "subject" text NOT NULL,
  "raw_body" text NOT NULL,
  "received_at" timestamp with time zone NOT NULL,
  "response_deadline_at" timestamp with time zone,
  "triage" jsonb,
  "quality_score" integer,
  "manager_verdict" "review_verdict",
  "triaged_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "inbound_intakes" ADD CONSTRAINT "inbound_intakes_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "inbound_intakes_status_received_at_idx" ON "inbound_intakes" USING btree ("status", "received_at");--> statement-breakpoint
CREATE INDEX "inbound_intakes_lead_id_idx" ON "inbound_intakes" USING btree ("lead_id");
