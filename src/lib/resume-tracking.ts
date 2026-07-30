import { z } from "zod";

const leadIdSchema = z.string().uuid();

export type ResumeClickEvent = {
  leadId: string;
  type: "resume_click";
  metadata: {
    userAgent: string | null;
    referer: string | null;
    coarseGeo: {
      country: string | null;
      region: string | null;
    };
  };
  occurredAt: Date;
};

export function parseTrackedLeadId(leadId: string): string {
  return leadIdSchema.parse(leadId);
}

export function createResumeClickEvent({
  country,
  ipAddress: _ipAddress,
  leadId,
  occurredAt,
  referer,
  region,
  userAgent,
}: {
  country: string | null;
  ipAddress?: string | null;
  leadId: string;
  occurredAt: Date;
  referer: string | null;
  region: string | null;
  userAgent: string | null;
}): ResumeClickEvent {
  void _ipAddress;

  return {
    leadId: parseTrackedLeadId(leadId),
    type: "resume_click",
    occurredAt,
    metadata: {
      userAgent,
      referer,
      coarseGeo: {
        country,
        region,
      },
    },
  };
}

export function trackedResumeRedirect(requestUrl: string): string {
  return new URL("/resume", requestUrl).toString();
}
