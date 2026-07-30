"use server";

import { currentUser } from "@clerk/nextjs/server";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db/client";
import { settings } from "@/db/schema";
import { isAllowedUserEmail, isLocalAuthBypassEnabled } from "@/lib/auth";
import type { SettingsActionState } from "./action-state";

const settingsInputSchema = z.object({
  dailySendCap: z.coerce.number().int().min(1).max(50),
  directorModel: z.string().trim().min(1).max(200),
  gmailAlertSenders: z.string().trim().max(2_000),
  gmailReplyQueries: z.string().trim().max(2_000),
  managerModel: z.string().trim().min(1).max(200),
  llmProvider: z.enum(["codex_local", "openai", "openrouter"]),
  sequenceStep1: z.coerce.number().int().min(0).max(60),
  sequenceStep2: z.coerce.number().int().min(0).max(60),
  sequenceStep3: z.coerce.number().int().min(0).max(60),
  sequenceStep4: z.coerce.number().int().min(0).max(60),
  weeklyQuotaTarget: z.coerce.number().int().min(1).max(100),
  workerModels: z.string().trim().min(1).max(2_000),
});

function lines(value: string): string[] {
  return value
    .split(/\r?\n|,/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

async function allowed(): Promise<string | null> {
  if (isLocalAuthBypassEnabled()) return null;

  const user = await currentUser();
  const email = user?.primaryEmailAddress?.emailAddress;

  if (!user) return "Sign in is required to update settings.";
  if (!isAllowedUserEmail({ email, allowedEmail: process.env.ALLOWED_USER_EMAIL })) {
    return "This account is not allowed to update JobPilot.";
  }

  return null;
}

export async function saveSettingsAction(
  _previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const authorizationError = await allowed();
  if (authorizationError) return { message: authorizationError, status: "error" };

  try {
    const input = settingsInputSchema.parse({
      dailySendCap: formData.get("dailySendCap"),
      directorModel: formData.get("directorModel"),
      gmailAlertSenders: formData.get("gmailAlertSenders"),
      gmailReplyQueries: formData.get("gmailReplyQueries"),
      managerModel: formData.get("managerModel"),
      llmProvider: formData.get("llmProvider"),
      sequenceStep1: formData.get("sequenceStep1"),
      sequenceStep2: formData.get("sequenceStep2"),
      sequenceStep3: formData.get("sequenceStep3"),
      sequenceStep4: formData.get("sequenceStep4"),
      weeklyQuotaTarget: formData.get("weeklyQuotaTarget"),
      workerModels: formData.get("workerModels"),
    });
    const values = {
      dailySendCap: input.dailySendCap,
      gmailLabelFilters: {
        alertSenders: lines(input.gmailAlertSenders),
        replySearchQueries: lines(input.gmailReplyQueries),
      },
      modelChoices: {
        director: input.directorModel,
        manager: input.managerModel,
        workers: lines(input.workerModels),
      },
      llmProvider: input.llmProvider,
      sequenceDayOffsets: {
        step1: input.sequenceStep1,
        step2: input.sequenceStep2,
        step3: input.sequenceStep3,
        step4: input.sequenceStep4,
      },
      weeklyQuotaTarget: input.weeklyQuotaTarget,
    };
    const db = getDb();
    const [existing] = await db.select({ id: settings.id }).from(settings).limit(1);

    if (existing) {
      await db
        .update(settings)
        .set({ ...values, updatedAt: new Date() })
        .where(eq(settings.id, existing.id));
    } else {
      await db.insert(settings).values(values);
    }

    revalidatePath("/");
    revalidatePath("/pipeline");
    revalidatePath("/settings");
    return { message: "Settings saved.", status: "success" };
  } catch (error) {
    return {
      message: error instanceof Error ? error.message : "Settings could not be saved.",
      status: "error",
    };
  }
}
