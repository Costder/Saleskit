export type LeadSource =
  | "csv"
  | "email_alert"
  | "hn"
  | "inbound"
  | "manual"
  | "referral"
  | "x";

export function leadNaturalKey({
  source,
  sourceRef,
}: {
  source: LeadSource;
  sourceRef: string;
}): string {
  const normalizedRef = sourceRef.trim().toLowerCase();

  if (normalizedRef.length === 0) {
    throw new Error("sourceRef is required");
  }

  return `${source}:${normalizedRef}`;
}
