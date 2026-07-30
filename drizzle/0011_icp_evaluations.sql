ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'icp_evaluate';--> statement-breakpoint
CREATE TABLE "icp_profiles" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "name" text DEFAULT 'My ideal customer' NOT NULL,
  "profile_text" text NOT NULL,
  "problems_text" text DEFAULT '' NOT NULL,
  "solutions_text" text DEFAULT '' NOT NULL,
  "proof_text" text DEFAULT '' NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "icp_evaluations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "profile_id" uuid NOT NULL,
  "lead_id" uuid NOT NULL,
  "profile_snapshot" jsonb NOT NULL,
  "evaluation" jsonb NOT NULL,
  "quality_score" integer NOT NULL,
  "manager_verdict" "review_verdict" NOT NULL,
  "evaluated_at" timestamp with time zone NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "icp_evaluations" ADD CONSTRAINT "icp_evaluations_profile_id_icp_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."icp_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "icp_evaluations" ADD CONSTRAINT "icp_evaluations_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "icp_profiles_active_updated_at_idx" ON "icp_profiles" USING btree ("is_active", "updated_at");--> statement-breakpoint
CREATE INDEX "icp_evaluations_profile_lead_evaluated_at_idx" ON "icp_evaluations" USING btree ("profile_id", "lead_id", "evaluated_at");--> statement-breakpoint
CREATE INDEX "icp_evaluations_lead_evaluated_at_idx" ON "icp_evaluations" USING btree ("lead_id", "evaluated_at");
