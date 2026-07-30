ALTER TABLE "agent_runs" ADD COLUMN "provider" text DEFAULT 'openrouter' NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD COLUMN "prompt_chars" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD COLUMN "max_output_tokens" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD COLUMN "usage_source" text DEFAULT 'unknown' NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD COLUMN "cost_source" text DEFAULT 'unknown' NOT NULL;--> statement-breakpoint
CREATE INDEX "agent_runs_provider_model_created_at_idx" ON "agent_runs" USING btree ("provider","model","created_at");