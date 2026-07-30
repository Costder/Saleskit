"use server";

import { randomUUID } from "node:crypto";
import { currentUser } from "@clerk/nextjs/server";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db/client";
import { icpProfiles, leads, tasks } from "@/db/schema";
import { isAllowedUserEmail, isLocalAuthBypassEnabled } from "@/lib/auth";
import { evaluateIcpJob } from "@/lib/jobs";
import type { IcpActionState } from "./action-state";

const profileInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  problemsText: z.string().trim().max(8_000),
  profileText: z.string().trim().min(120).max(30_000),
  proofText: z.string().trim().max(8_000),
  solutionsText: z.string().trim().max(8_000),
});

const leadIdSchema = z.string().uuid();

const quickTargetSchema = z.object({
  company: z.string().trim().min(1).max(200),
  contactName: z.string().trim().max(200).optional(),
  contactRole: z.string().trim().max(200).optional(),
  context: z.string().trim().min(20).max(4_000),
});

async function authorize(): Promise<string | null> {
  if (isLocalAuthBypassEnabled()) return null;

  const user = await currentUser();
  const email = user?.primaryEmailAddress?.emailAddress;
  if (!user) return "Sign in is required to use Target and fit.";
  if (!isAllowedUserEmail({ email, allowedEmail: process.env.ALLOWED_USER_EMAIL })) {
    return "This account is not allowed to use Target and fit.";
  }
  return null;
}

function actionError(error: unknown): IcpActionState {
  return {
    message: error instanceof Error ? error.message : "The ideal customer workspace could not be updated.",
    status: "error",
  };
}

async function uploadedText(value: FormDataEntryValue | null): Promise<string | null> {
  if (!(value instanceof File) || value.size === 0) return null;
  if (value.size > 200_000) throw new Error("The uploaded profile must be smaller than 200 KB.");
  if (!/\.(md|txt)$/i.test(value.name)) {
    throw new Error("Upload a plain-text .txt or Markdown .md profile, or paste it below.");
  }
  return (await value.text()).trim();
}

function revalidateIcp(leadId?: string): void {
  revalidatePath("/");
  revalidatePath("/ideal-customer");
  revalidatePath("/pipeline");
  revalidatePath("/stats");
  if (leadId) revalidatePath(`/leads/${leadId}`);
}

async function queueIcpEvaluation({
  db,
  leadId,
  profileId,
}: {
  db: ReturnType<typeof getDb>;
  leadId: string;
  profileId: string;
}): Promise<IcpActionState> {
  const [task] = await db
    .insert(tasks)
    .values({
      assignedTier: "worker",
      leadId,
      mandate: {
        inputRefs: [profileId],
        objective: "Evaluate one lead against the saved ideal customer profile",
        outputSchemaId: "icp-evaluator.v1",
        rubricId: "icp-evaluation.rubric.v1",
        tokenBudget: 750,
      },
      priority: 92,
      status: "queued",
      type: "icp_evaluate",
    })
    .returning({ id: tasks.id });
  if (!task) throw new Error("The ICP evaluation task could not be created.");

  const result = await evaluateIcpJob(db, { maxTasks: 1 });
  const [completedTask] = await db
    .select({ outputRef: tasks.outputRef, status: tasks.status })
    .from(tasks)
    .where(and(eq(tasks.id, task.id), eq(tasks.type, "icp_evaluate")))
    .limit(1);

  if (completedTask?.status === "human_flagged") {
    return { message: `Saved and waiting for the agent: ${completedTask.outputRef ?? "needs attention"}`, status: "warning" };
  }
  if (completedTask?.status === "escalated" || completedTask?.status === "failed") {
    return { message: completedTask.outputRef ?? "The evaluation needs more evidence.", status: "warning" };
  }
  return { message: result.summary ?? "Fit evaluation is ready to review.", status: "success" };
}

export async function saveIcpProfileAction(
  _previousState: IcpActionState,
  formData: FormData,
): Promise<IcpActionState> {
  void _previousState;
  const authorizationError = await authorize();
  if (authorizationError) return { message: authorizationError, status: "error" };

  try {
    const uploadedProfile = await uploadedText(formData.get("profileUpload"));
    const input = profileInputSchema.parse({
      name: formData.get("name"),
      problemsText: formData.get("problemsText"),
      profileText: uploadedProfile ?? formData.get("profileText"),
      proofText: formData.get("proofText"),
      solutionsText: formData.get("solutionsText"),
    });
    const db = getDb();
    const [currentProfile] = await db
      .select({ id: icpProfiles.id })
      .from(icpProfiles)
      .where(eq(icpProfiles.isActive, true))
      .orderBy(icpProfiles.updatedAt)
      .limit(1);
    const values = { ...input, isActive: true, updatedAt: new Date() };

    if (currentProfile) {
      await db.update(icpProfiles).set(values).where(eq(icpProfiles.id, currentProfile.id));
    } else {
      await db.insert(icpProfiles).values(input);
    }
    revalidateIcp();
    return { message: "Your ideal customer profile is saved.", status: "success" };
  } catch (error) {
    return actionError(error);
  }
}

export async function evaluateIcpLeadAction(
  _previousState: IcpActionState,
  formData: FormData,
): Promise<IcpActionState> {
  void _previousState;
  const authorizationError = await authorize();
  if (authorizationError) return { message: authorizationError, status: "error" };

  try {
    const leadId = leadIdSchema.parse(formData.get("leadId"));
    const db = getDb();
    const [profile] = await db
      .select({ id: icpProfiles.id })
      .from(icpProfiles)
      .where(eq(icpProfiles.isActive, true))
      .orderBy(icpProfiles.updatedAt)
      .limit(1);
    if (!profile) {
      return { message: "Save your ideal customer profile before checking a fit.", status: "warning" };
    }
    const state = await queueIcpEvaluation({ db, leadId, profileId: profile.id });
    revalidateIcp(leadId);
    return state;
  } catch (error) {
    return actionError(error);
  }
}

export async function addAndEvaluateIcpTargetAction(
  _previousState: IcpActionState,
  formData: FormData,
): Promise<IcpActionState> {
  void _previousState;
  const authorizationError = await authorize();
  if (authorizationError) return { message: authorizationError, status: "error" };

  try {
    const input = quickTargetSchema.parse({
      company: formData.get("company"),
      contactName: formData.get("contactName") || undefined,
      contactRole: formData.get("contactRole") || undefined,
      context: formData.get("context"),
    });
    const db = getDb();
    const [profile] = await db
      .select({ id: icpProfiles.id })
      .from(icpProfiles)
      .where(eq(icpProfiles.isActive, true))
      .orderBy(icpProfiles.updatedAt)
      .limit(1);
    if (!profile) {
      return { message: "Save your ideal customer profile before checking a fit.", status: "warning" };
    }
    const sourceRef = `icp-${randomUUID()}`;
    const [lead] = await db
      .insert(leads)
      .values({
        compNote: input.context,
        company: input.company,
        contactName: input.contactName ?? null,
        contactRole: input.contactRole ?? null,
        locationType: "other",
        roleTitle: "Potential founder or company",
        roleTrack: "other",
        source: "manual",
        sourceRef,
        sourceUrl: `https://jobpilot.invalid/icp/${sourceRef}`,
      })
      .returning({ id: leads.id });
    if (!lead) throw new Error("The company or person could not be saved.");

    const state = await queueIcpEvaluation({ db, leadId: lead.id, profileId: profile.id });
    revalidateIcp(lead.id);
    return state;
  } catch (error) {
    return actionError(error);
  }
}
