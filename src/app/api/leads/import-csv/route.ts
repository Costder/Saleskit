import { currentUser } from "@clerk/nextjs/server";
import { getDb } from "@/db/client";
import { isAllowedUserEmail, isLocalAuthBypassEnabled } from "@/lib/auth";
import { parseCsvLeadCandidates } from "@/lib/csv-import";
import { upsertLeadCandidates } from "@/lib/lead-ingest";

export const runtime = "nodejs";

function jsonError(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

async function allowedUserResponse(): Promise<Response | null> {
  if (isLocalAuthBypassEnabled()) return null;

  const user = await currentUser();
  const email = user?.primaryEmailAddress?.emailAddress;

  if (!user) {
    return jsonError("Unauthorized", 401);
  }

  if (
    !isAllowedUserEmail({
      email,
      allowedEmail: process.env.ALLOWED_USER_EMAIL,
    })
  ) {
    return jsonError("Forbidden", 403);
  }

  return null;
}

export async function POST(request: Request) {
  const unauthorized = await allowedUserResponse();
  if (unauthorized) {
    return unauthorized;
  }

  try {
    const candidates = parseCsvLeadCandidates(await request.text());
    const { itemsProcessed } = await upsertLeadCandidates(getDb(), candidates);

    return Response.json({
      ok: true,
      parsed: candidates.length,
      inserted: itemsProcessed,
      duplicates: candidates.length - itemsProcessed,
    });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "CSV import failed",
      400,
    );
  }
}
