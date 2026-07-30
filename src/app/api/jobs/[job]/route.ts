import type { NextRequest } from "next/server";
import { eq } from "drizzle-orm";

import { getDb } from "@/db/client";
import { jobRuns } from "@/db/schema";
import { hasValidCronAuthorization, isKnownJob, jobHandlers } from "@/lib/jobs";

export const runtime = "nodejs";

type JobRouteContext = {
  params: Promise<{
    job: string;
  }>;
};

function unauthorized() {
  return Response.json({ error: "Unauthorized" }, { status: 401 });
}

export async function POST(request: NextRequest, context: JobRouteContext) {
  const cronSecret = process.env.CRON_SECRET;
  if (!hasValidCronAuthorization(request.headers.get("authorization"), cronSecret)) {
    return unauthorized();
  }

  const { job } = await context.params;
  if (!isKnownJob(job)) {
    return Response.json(
      { error: "Unknown job", knownJobs: Object.keys(jobHandlers) },
      { status: 404 }
    );
  }

  const db = getDb();
  const startedAt = new Date();
  const [run] = await db
    .insert(jobRuns)
    .values({
      job,
      startedAt,
      status: "running",
    })
    .returning({ id: jobRuns.id });

  try {
    const result = await jobHandlers[job](db);
    const finishedAt = new Date();

    await db
      .update(jobRuns)
      .set({
        finishedAt,
        status: "success",
        itemsProcessed: result.itemsProcessed,
        updatedAt: finishedAt,
      })
      .where(eq(jobRuns.id, run.id));

    return Response.json({
      ok: true,
      job,
      itemsProcessed: result.itemsProcessed,
      summary: result.summary ?? null,
    });
  } catch (error) {
    const finishedAt = new Date();
    const message = error instanceof Error ? error.message : "Unknown job failure";

    await db
      .update(jobRuns)
      .set({
        finishedAt,
        status: "failed",
        error: message,
        updatedAt: finishedAt,
      })
      .where(eq(jobRuns.id, run.id));

    return Response.json({ error: message }, { status: 500 });
  }
}
