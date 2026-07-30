"use server";

import { currentUser } from "@clerk/nextjs/server";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db/client";
import { reviews, systemArtifacts } from "@/db/schema";
import { isAllowedUserEmail, isLocalAuthBypassEnabled } from "@/lib/auth";
import {
  directorRecommendationKey,
  directorReportSchema,
} from "@/lib/system-artifacts";

const decisionInputSchema = z.object({
  artifactId: z.string().uuid(),
  decision: z.enum(["approved", "dismissed"]),
  recommendationKey: z.string().regex(/^recommendation-[0-2]$/),
});

async function authorize(): Promise<void> {
  if (isLocalAuthBypassEnabled()) return;

  const user = await currentUser();
  const email = user?.primaryEmailAddress?.emailAddress;

  if (!user) throw new Error("Sign in is required to decide on a Director recommendation.");
  if (!isAllowedUserEmail({ email, allowedEmail: process.env.ALLOWED_USER_EMAIL })) {
    throw new Error("This account is not allowed to update JobPilot.");
  }
}

export async function recordDirectorRecommendationDecision(formData: FormData): Promise<void> {
  await authorize();
  const input = decisionInputSchema.parse({
    artifactId: formData.get("artifactId"),
    decision: formData.get("decision"),
    recommendationKey: formData.get("recommendationKey"),
  });
  const db = getDb();
  const [artifact] = await db
    .select({ id: systemArtifacts.id, kind: systemArtifacts.kind, payload: systemArtifacts.payload, taskId: systemArtifacts.taskId })
    .from(systemArtifacts)
    .where(eq(systemArtifacts.id, input.artifactId))
    .limit(1);

  if (!artifact || artifact.kind !== "director_report") {
    throw new Error("Director report not found.");
  }

  const report = directorReportSchema.parse(artifact.payload);
  const index = Number(input.recommendationKey.slice("recommendation-".length));
  if (directorRecommendationKey(index) !== input.recommendationKey || !report.recommendations[index]) {
    throw new Error("Director recommendation not found.");
  }

  const decisions = { ...report.decisions, [input.recommendationKey]: input.decision };
  await db
    .update(systemArtifacts)
    .set({ payload: { ...report, decisions }, updatedAt: new Date() })
    .where(eq(systemArtifacts.id, artifact.id));

  if (artifact.taskId) {
    await db.insert(reviews).values({
      taskId: artifact.taskId,
      reviewerTier: "human",
      verdict: input.decision === "approved" ? "pass" : "reject",
      rubricScores: {
        director_recommendation: {
          pass: input.decision === "approved",
          reason: `${input.recommendationKey} ${input.decision} by the user.`,
        },
      },
    });
  }

  revalidatePath("/");
  revalidatePath("/ops");
  revalidatePath("/stats");
}
