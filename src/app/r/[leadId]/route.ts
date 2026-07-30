import type { NextRequest } from "next/server";
import { ZodError } from "zod";
import { getDb } from "@/db/client";
import { events } from "@/db/schema";
import {
  createResumeClickEvent,
} from "@/lib/resume-tracking";

export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  context: RouteContext<"/r/[leadId]">,
) {
  const { leadId } = await context.params;

  try {
    const event = createResumeClickEvent({
      leadId,
      occurredAt: new Date(),
      referer: request.headers.get("referer"),
      userAgent: request.headers.get("user-agent"),
      country: request.headers.get("x-vercel-ip-country"),
      region: request.headers.get("x-vercel-ip-country-region"),
      ipAddress: request.headers.get("x-forwarded-for"),
    });

    try {
      await getDb().insert(events).values({
        leadId: event.leadId,
        type: event.type,
        metadata: event.metadata,
        occurredAt: event.occurredAt,
      });
    } catch (error) {
      console.warn("Resume click analytics logging failed", error);
    }

    return new Response(null, { headers: { location: "/resume" }, status: 302 });
  } catch (error) {
    if (error instanceof ZodError) {
      return Response.json({ error: "Unknown lead" }, { status: 404 });
    }

    throw error;
  }
}
