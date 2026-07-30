"use server";

import { currentUser } from "@clerk/nextjs/server";
import { and, eq, gte } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db/client";
import { jobRuns, tasks } from "@/db/schema";
import { isAllowedUserEmail, isLocalAuthBypassEnabled } from "@/lib/auth";
import {
  aftercareLeadsJob,
  buildBriefsJob,
  draftQualifiedLeadsJob,
  ingestHnLeads,
  researchLeadsJob,
  scoreLeadsJob,
} from "@/lib/jobs";
import type { AgentCommandState } from "./action-state";

const commandSchema = z.enum(["aftercare", "brief", "discover", "draft", "qualify", "research"]);

const commandJobs = {
  aftercare: "aftercare",
  brief: "build-briefs",
  discover: "ingest-hn",
  draft: "draft-outreach",
  qualify: "score-leads",
  research: "research-leads",
} as const;

const taskTypeByCommand = {
  aftercare: "aftercare",
  brief: "brief",
  draft: "draft",
  qualify: "score",
  research: "research",
} as const;

async function authorize(): Promise<string | null> {
  if (isLocalAuthBypassEnabled()) return null;

  const user = await currentUser();
  const email = user?.primaryEmailAddress?.emailAddress;
  if (!user) return "Sign in is required to run agents.";
  if (!isAllowedUserEmail({ email, allowedEmail: process.env.ALLOWED_USER_EMAIL })) {
    return "This account is not allowed to run JobPilot agents.";
  }

  return null;
}

async function execute(command: z.infer<typeof commandSchema>) {
  const db = getDb();
  const job = commandJobs[command];
  const startedAt = new Date();
  const [run] = await db
    .insert(jobRuns)
    .values({ job, startedAt, status: "running" })
    .returning({ id: jobRuns.id });

  if (!run) throw new Error("JobPilot could not create an agent run.");

  try {
    const result = command === "discover"
      ? await ingestHnLeads(db)
      : command === "research"
        ? await researchLeadsJob(db, { maxTasks: 1 })
        : command === "qualify"
        ? await scoreLeadsJob(db, { maxTasks: 2 })
        : command === "draft"
          ? await draftQualifiedLeadsJob(db, { maxTasks: 2 })
          : command === "brief"
            ? await buildBriefsJob(db, { maxTasks: 1 })
            : await aftercareLeadsJob(db, { maxTasks: 1 });
    const finishedAt = new Date();
    const taskType = command === "discover" ? undefined : taskTypeByCommand[command];
    const [flaggedTask] = taskType
      ? await db
          .select({ outputRef: tasks.outputRef })
          .from(tasks)
          .where(
            and(
              eq(tasks.type, taskType),
              eq(tasks.status, "human_flagged"),
              gte(tasks.createdAt, startedAt),
            ),
          )
          .limit(1)
      : [];

    if (flaggedTask?.outputRef) {
      throw new Error(flaggedTask.outputRef);
    }

    await db
      .update(jobRuns)
      .set({
        finishedAt,
        itemsProcessed: result.itemsProcessed,
        status: "success",
        updatedAt: finishedAt,
      })
      .where(eq(jobRuns.id, run.id));
    return result.summary ?? `processed ${result.itemsProcessed} item${result.itemsProcessed === 1 ? "" : "s"}`;
  } catch (error) {
    const finishedAt = new Date();
    const message = error instanceof Error ? error.message : "Agent run failed.";
    await db
      .update(jobRuns)
      .set({ error: message, finishedAt, status: "failed", updatedAt: finishedAt })
      .where(eq(jobRuns.id, run.id));
    throw error;
  }
}

export async function runAgentCommandAction(
  _previousState: AgentCommandState,
  formData: FormData,
): Promise<AgentCommandState> {
  const authorizationError = await authorize();
  if (authorizationError) return { message: authorizationError, status: "error" };

  try {
    const command = commandSchema.parse(formData.get("command"));
    const summary = await execute(command);
    revalidatePath("/");
    revalidatePath("/agents");
    revalidatePath("/command-center");
    revalidatePath("/ops");
    revalidatePath("/pipeline");
    revalidatePath("/stats");
    return { message: summary, status: "success" };
  } catch (error) {
    return {
      message: error instanceof Error ? error.message : "Agent run failed.",
      status: "error",
    };
  }
}
