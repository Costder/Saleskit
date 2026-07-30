"use server";

import { randomUUID } from "node:crypto";
import { currentUser } from "@clerk/nextjs/server";
import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db/client";
import { inboundIntakes, leads, tasks, touches } from "@/db/schema";
import { isAllowedUserEmail, isLocalAuthBypassEnabled } from "@/lib/auth";
import { triageInboundJob } from "@/lib/jobs";
import type { DraftActionState } from "@/app/leads/action-state";

const inboundInputSchema = z.object({
  company: z.string().trim().min(1).max(200),
  contactEmail: z.string().trim().email().max(320).optional(),
  contactName: z.string().trim().max(200).optional(),
  roleTitle: z.string().trim().min(1).max(200),
  senderName: z.string().trim().max(200).optional(),
  subject: z.string().trim().min(1).max(300),
  body: z.string().trim().min(20).max(12_000),
  channel: z.enum(["email", "linkedin", "x_dm", "other"]),
});

async function authorize(): Promise<string | null> {
  if (isLocalAuthBypassEnabled()) return null;
  const user = await currentUser();
  const email = user?.primaryEmailAddress?.emailAddress;

  if (!user) return "Sign in is required to update the inbox.";
  if (!isAllowedUserEmail({ email, allowedEmail: process.env.ALLOWED_USER_EMAIL })) {
    return "This account is not allowed to update JobPilot.";
  }
  return null;
}

function refreshInbox(leadId?: string): void {
  revalidatePath("/");
  revalidatePath("/inbox");
  revalidatePath("/pipeline");
  if (leadId) revalidatePath(`/leads/${leadId}`);
}

function actionError(error: unknown): DraftActionState {
  return {
    message: error instanceof Error ? error.message : "The inbox item could not be saved.",
    status: "error",
  };
}

export async function captureInboundAction(
  _previousState: DraftActionState,
  formData: FormData,
): Promise<DraftActionState> {
  const authorizationError = await authorize();
  if (authorizationError) return { message: authorizationError, status: "error" };

  try {
    const input = inboundInputSchema.parse({
      body: formData.get("body"),
      channel: formData.get("channel"),
      company: formData.get("company"),
      contactEmail: formData.get("contactEmail") || undefined,
      contactName: formData.get("contactName") || undefined,
      roleTitle: formData.get("roleTitle"),
      senderName: formData.get("senderName") || undefined,
      subject: formData.get("subject"),
    });
    const db = getDb();
    const now = new Date();
    const sourceRef = `inbound-${randomUUID()}`;
    const [lead] = await db
      .insert(leads)
      .values({
        company: input.company,
        contactEmail: input.contactEmail ?? null,
        contactName: input.contactName ?? null,
        contactRole: null,
        locationType: "other",
        roleTitle: input.roleTitle,
        roleTrack: "other",
        source: "inbound",
        sourceRef,
        sourceUrl: `https://jobpilot.invalid/inbound/${sourceRef}`,
      })
      .returning({ id: leads.id });

    if (!lead) throw new Error("The incoming opportunity could not be saved.");

    const [intake] = await db
      .insert(inboundIntakes)
      .values({
        leadId: lead.id,
        rawBody: input.body,
        receivedAt: now,
        senderEmail: input.contactEmail ?? null,
        senderName: input.senderName ?? input.contactName ?? null,
        subject: input.subject,
      })
      .returning({ id: inboundIntakes.id });

    if (!intake) throw new Error("The incoming message could not be saved.");

    await Promise.all([
      db.insert(touches).values({
        bodyFinal: input.body,
        channel: input.channel,
        direction: "inbound",
        leadId: lead.id,
        sentAt: now,
        subject: input.subject,
        templateKey: "inbound_intake",
      }),
      db.insert(tasks).values({
        assignedTier: "worker",
        leadId: lead.id,
        mandate: {
          objective: "Prepare the safest next step for an incoming opportunity",
          inputRefs: [intake.id],
          outputSchemaId: "inbound-triage.v1",
          rubricId: "inbound-triage.rubric.v1",
          tokenBudget: 1_000,
        },
        priority: 95,
        status: "queued",
        type: "inbound_triage",
      }),
    ]);
    refreshInbox(lead.id);
    return { message: "Saved. Press Prepare next message to make the reply and call plan.", status: "success" };
  } catch (error) {
    return actionError(error);
  }
}

export async function prepareInboundAction(
  _previousState: DraftActionState,
  _formData: FormData,
): Promise<DraftActionState> {
  void _previousState;
  void _formData;
  const authorizationError = await authorize();
  if (authorizationError) return { message: authorizationError, status: "error" };

  try {
    const db = getDb();
    await db
      .update(tasks)
      .set({ status: "queued", updatedAt: new Date() })
      .where(
        and(
          eq(tasks.type, "inbound_triage"),
          eq(tasks.status, "human_flagged"),
          sql`${tasks.outputRef} ilike '%Local Codex usage limit%'`,
        ),
      );
    const result = await triageInboundJob(db, { maxTasks: 1 });
    const [flagged] = await db
      .select({ outputRef: tasks.outputRef })
      .from(tasks)
      .where(
        and(
          eq(tasks.type, "inbound_triage"),
          eq(tasks.status, "human_flagged"),
        ),
      )
      .limit(1);
    refreshInbox();

    if (flagged?.outputRef) {
      return { message: `Saved and waiting for the agent: ${flagged.outputRef}`, status: "warning" };
    }
    return { message: result.summary ?? "Prepared the next incoming message.", status: "success" };
  } catch (error) {
    return actionError(error);
  }
}
