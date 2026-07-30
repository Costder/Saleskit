import { createHash } from "node:crypto";
import type { IngestLeadCandidate } from "./lead-ingest";
import { normalizeLeadCandidate } from "./lead-ingest";

type CsvRow = Record<string, string>;

const headerAliases: Record<string, readonly string[]> = {
  company: ["company", "company_name", "employer"],
  roleTitle: ["role_title", "title", "job_title", "role"],
  sourceUrl: ["source_url", "url", "job_url", "listing_url"],
  sourceRef: ["source_ref", "source_id", "id"],
  companyDomain: ["company_domain", "domain"],
  contactEmail: ["contact_email", "email"],
  contactName: ["contact_name", "name"],
  contactRole: ["contact_role", "contact_title"],
  contactXHandle: ["contact_x_handle", "x_handle", "twitter_handle"],
  contactLinkedinUrl: ["contact_linkedin_url", "linkedin_url"],
  compNote: ["comp_note", "compensation_note"],
  officialApplyUrl: ["official_apply_url", "apply_url"],
  location: ["location"],
  roleTrack: ["role_track", "track"],
};

const roleTrackTokens: Array<[RegExp, IngestLeadCandidate["roleTrack"]]> = [
  [/\bforward deployed\b|\bfde\b/, "fde"],
  [/\bsales engineer\b|\bsolutions engineer\b/, "sales_eng"],
  [
    /\bsoftware engineer\b|\bbackend\b|\bfront[- ]?end\b|\bfull[- ]stack\b|\bplatform\b|\binfra\b|\bdevops\b|\bsre\b|\bsystems engineer\b|\bml engineer\b|\bmachine learning\b|\bdata engineer\b/,
    "swe",
  ],
];

const locationTokens: Array<[RegExp, IngestLeadCandidate["locationType"]]> = [
  [/\bphoenix\b/, "phoenix"],
  [/\bhybrid\b/, "hybrid"],
  [/\bremote\b|\banywhere\b|\bwork from anywhere\b/, "remote"],
];

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  let rowHasContent = false;
  let index = 0;
  const input = text.replace(/^\ufeff/, "");

  const finishCell = (): void => {
    row.push(cell);
    cell = "";
  };

  const finishRow = (): void => {
    if (rowHasContent || cell.length > 0 || row.length > 0) {
      finishCell();
      rows.push(row);
    }

    row = [];
    cell = "";
    rowHasContent = false;
  };

  while (index < input.length) {
    const char = input[index];

    if (inQuotes) {
      if (char === "\"" && input[index + 1] === "\"") {
        cell += "\"";
        rowHasContent = true;
        index += 2;
        continue;
      }

      if (char === "\"") {
        inQuotes = false;
        index += 1;
        continue;
      }

      cell += char;
      rowHasContent = true;
      index += 1;
      continue;
    }

    if (char === "\"") {
      inQuotes = true;
      rowHasContent = true;
      index += 1;
      continue;
    }

    if (char === ",") {
      finishCell();
      rowHasContent = true;
      index += 1;
      continue;
    }

    if (char === "\n") {
      finishRow();
      index += 1;
      continue;
    }

    if (char === "\r") {
      index += 1;
      continue;
    }

    cell += char;
    rowHasContent = true;
    index += 1;
  }

  if (inQuotes) {
    throw new Error("CSV row contains an unclosed quoted field");
  }

  finishRow();
  return rows;
}

function normalizeHeader(header: string): string {
  return header.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

function headerLookup(rowHeaders: readonly string[]): Map<string, number> {
  const lookup = new Map<string, number>();

  rowHeaders.forEach((header, index) => {
    const normalized = normalizeHeader(header);
    if (normalized && !lookup.has(normalized)) {
      lookup.set(normalized, index);
    }
  });

  return lookup;
}

function rowToObject(headers: readonly string[], values: readonly string[]): CsvRow {
  const lookup = headerLookup(headers);
  const row: CsvRow = {};

  for (const [fieldName, aliases] of Object.entries(headerAliases)) {
    for (const alias of aliases) {
      const index = lookup.get(alias);
      if (index === undefined) {
        continue;
      }

      row[fieldName] = values[index]?.trim() ?? "";
      break;
    }
  }

  return row;
}

function requiredText(value: string | undefined, field: string, rowNumber: number): string {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) {
    throw new Error(`CSV row ${rowNumber}: ${field} is required`);
  }

  return trimmed;
}

function optionalText(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function normalizedSourceRef(row: CsvRow): string {
  const explicitSourceRef = optionalText(row.sourceRef);
  if (explicitSourceRef) {
    return explicitSourceRef;
  }

  const material = [row.company, row.roleTitle, row.sourceUrl]
    .map((value) => value?.trim() ?? "")
    .join("|");

  return createHash("sha256").update(material).digest("hex").slice(0, 16);
}

function normalizeRoleTrack(
  row: CsvRow,
  roleTitle: string,
): IngestLeadCandidate["roleTrack"] | undefined {
  const explicit = row.roleTrack?.trim().toLowerCase();
  if (explicit === "swe" || explicit === "fde" || explicit === "sales_eng" || explicit === "other") {
    return explicit;
  }

  const normalizedTitle = roleTitle.toLowerCase();
  for (const [pattern, roleTrack] of roleTrackTokens) {
    if (pattern.test(normalizedTitle)) {
      return roleTrack;
    }
  }

  return undefined;
}

function normalizeLocationType(location: string | undefined): IngestLeadCandidate["locationType"] | undefined {
  const normalized = location?.trim().toLowerCase();
  if (!normalized) {
    return undefined;
  }

  for (const [pattern, locationType] of locationTokens) {
    if (pattern.test(normalized)) {
      return locationType;
    }
  }

  return undefined;
}

function parseLeadRow(row: CsvRow, rowNumber: number): IngestLeadCandidate {
  const company = requiredText(row.company, "company", rowNumber);
  const roleTitle = requiredText(row.roleTitle, "roleTitle", rowNumber);
  const sourceUrl = requiredText(row.sourceUrl, "sourceUrl", rowNumber);

  return normalizeLeadCandidate({
    company,
    roleTitle,
    source: "csv",
    sourceRef: normalizedSourceRef(row),
    sourceUrl,
    companyDomain: optionalText(row.companyDomain),
    contactEmail: optionalText(row.contactEmail),
    contactName: optionalText(row.contactName),
    contactRole: optionalText(row.contactRole),
    contactXHandle: optionalText(row.contactXHandle),
    contactLinkedinUrl: optionalText(row.contactLinkedinUrl),
    compNote: optionalText(row.compNote),
    officialApplyUrl: optionalText(row.officialApplyUrl),
    roleTrack: normalizeRoleTrack(row, roleTitle),
    locationType: normalizeLocationType(row.location),
  });
}

export function parseCsvLeadCandidates(csvText: string): IngestLeadCandidate[] {
  const rows = parseCsvRows(csvText);

  if (rows.length === 0) {
    return [];
  }

  const [headerRow, ...dataRows] = rows;
  if (!headerRow || headerRow.length === 0) {
    return [];
  }

  const candidates: IngestLeadCandidate[] = [];

  dataRows.forEach((values, index) => {
    const rowNumber = index + 2;
    const row = rowToObject(headerRow, values);

    if (
      Object.values(row).every((value) => value === undefined || value.trim().length === 0)
    ) {
      return;
    }

    candidates.push(parseLeadRow(row, rowNumber));
  });

  return candidates;
}
