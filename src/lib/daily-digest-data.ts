import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { dailyDigests } from "@/db/schema";
import { phoenixDate } from "./daily-digest";

export type LatestDailyDigest = {
  generatedAt: Date;
  narrative: string;
  queueSummary: {
    approved: number;
    attention: number;
    pendingDrafts: number;
    queued: number;
  };
};

export type LatestDailyDigestSnapshot = {
  digest: LatestDailyDigest | null;
  unavailableReason?: string;
};

export async function getTodayDailyDigest(
  now = new Date(),
): Promise<LatestDailyDigestSnapshot> {
  if (!process.env.DATABASE_URL) {
    return {
      digest: null,
      unavailableReason: "Database is not configured.",
    };
  }

  try {
    const digestDate = new Date(`${phoenixDate(now)}T00:00:00.000Z`);
    const [digest] = await getDb()
      .select({
        generatedAt: dailyDigests.generatedAt,
        narrative: dailyDigests.narrative,
        queueSummary: dailyDigests.queueSummary,
      })
      .from(dailyDigests)
      .where(eq(dailyDigests.digestDate, digestDate))
      .limit(1);

    return { digest: digest ?? null };
  } catch (error) {
    return {
      digest: null,
      unavailableReason:
        error instanceof Error ? error.message : "Daily digest data is unavailable.",
    };
  }
}
