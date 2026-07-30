ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'research';--> statement-breakpoint
ALTER TYPE "public"."task_type" ADD VALUE IF NOT EXISTS 'aftercare';--> statement-breakpoint
ALTER TYPE "public"."note_kind" ADD VALUE IF NOT EXISTS 'company_research';--> statement-breakpoint
ALTER TYPE "public"."note_kind" ADD VALUE IF NOT EXISTS 'aftercare';
