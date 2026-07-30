import type { getDb } from "@/db/client";
import { leads } from "@/db/schema";
import type { LeadSource } from "./dedupe";
import { leadNaturalKey } from "./dedupe";

type Db = ReturnType<typeof getDb>;

export type IngestLeadCandidate = {
  company: string;
  roleTitle: string;
  source: LeadSource;
  sourceRef: string;
  sourceUrl: string;
  roleTrack?: "swe" | "fde" | "sales_eng" | "other";
  locationType?: "remote" | "phoenix" | "hybrid" | "other";
  companyDomain?: string | null;
  contactName?: string | null;
  contactRole?: string | null;
  contactEmail?: string | null;
  contactXHandle?: string | null;
  contactLinkedinUrl?: string | null;
  compNote?: string | null;
  officialApplyUrl?: string | null;
};

export type NormalizedLeadCandidate = Required<
  Pick<
    IngestLeadCandidate,
    "company" | "locationType" | "roleTitle" | "roleTrack" | "source" | "sourceRef" | "sourceUrl"
  >
> &
  Omit<
    IngestLeadCandidate,
    "company" | "locationType" | "roleTitle" | "roleTrack" | "sourceRef" | "sourceUrl"
  >;

function optionalText(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function requiredText(value: string, field: string): string {
  const trimmed = value.trim();

  if (!trimmed) {
    throw new Error(`${field} is required`);
  }

  return trimmed;
}

function normalizedSourceRef(source: LeadSource, sourceRef: string): string {
  return leadNaturalKey({ source, sourceRef }).slice(`${source}:`.length);
}

export function normalizeLeadCandidate(
  candidate: IngestLeadCandidate,
): NormalizedLeadCandidate {
  return {
    ...candidate,
    company: requiredText(candidate.company, "company"),
    roleTitle: requiredText(candidate.roleTitle, "roleTitle"),
    sourceRef: normalizedSourceRef(candidate.source, candidate.sourceRef),
    sourceUrl: requiredText(candidate.sourceUrl, "sourceUrl"),
    roleTrack: candidate.roleTrack ?? "other",
    locationType: candidate.locationType ?? "other",
    companyDomain: optionalText(candidate.companyDomain),
    contactName: optionalText(candidate.contactName),
    contactRole: optionalText(candidate.contactRole),
    contactEmail: optionalText(candidate.contactEmail),
    contactXHandle: optionalText(candidate.contactXHandle),
    contactLinkedinUrl: optionalText(candidate.contactLinkedinUrl),
    compNote: optionalText(candidate.compNote),
    officialApplyUrl: optionalText(candidate.officialApplyUrl),
  };
}

export async function upsertLeadCandidates(
  db: Db,
  candidates: readonly IngestLeadCandidate[],
): Promise<{ itemsProcessed: number }> {
  const rows = candidates.map(normalizeLeadCandidate);

  if (rows.length === 0) {
    return { itemsProcessed: 0 };
  }

  const inserted = await db
    .insert(leads)
    .values(
      rows.map((candidate) => ({
        company: candidate.company,
        companyDomain: candidate.companyDomain,
        contactName: candidate.contactName,
        contactRole: candidate.contactRole,
        contactEmail: candidate.contactEmail,
        contactXHandle: candidate.contactXHandle,
        contactLinkedinUrl: candidate.contactLinkedinUrl,
        roleTitle: candidate.roleTitle,
        roleTrack: candidate.roleTrack,
        locationType: candidate.locationType,
        source: candidate.source,
        sourceUrl: candidate.sourceUrl,
        sourceRef: candidate.sourceRef,
        compNote: candidate.compNote,
        officialApplyUrl: candidate.officialApplyUrl,
      })),
    )
    .onConflictDoNothing({
      target: [leads.source, leads.sourceRef],
    })
    .returning({ id: leads.id });

  return { itemsProcessed: inserted.length };
}
