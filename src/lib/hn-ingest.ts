import { z } from "zod";

export type HnRoleTrack = "swe" | "fde" | "sales_eng" | "other";
export type HnLocationType = "remote" | "phoenix" | "hybrid" | "other";

export type HnWhoIsHiringLeadCandidate = {
  company: string;
  roleTitle: string;
  roleTrack: HnRoleTrack;
  locationType: HnLocationType;
  source: "hn";
  sourceUrl: string;
  sourceRef: string;
  rawSourceText: string;
};

const hnCommentHitSchema = z.object({
  objectID: z.string().min(1),
  comment_text: z.string().nullable().optional(),
  story_id: z.union([z.string(), z.number()]).nullable().optional(),
  story_title: z.string().nullable().optional(),
  author: z.string().nullable().optional(),
  created_at: z.string().nullable().optional(),
  _tags: z.array(z.string()).nullable().optional(),
  type: z.string().nullable().optional(),
});

export type HnCommentHit = z.infer<typeof hnCommentHitSchema>;

const hnStoryHitSchema = z.object({
  objectID: z.string().min(1),
  title: z.string().nullable().optional(),
  created_at_i: z.number().nullable().optional(),
});

const hnSearchResponseSchema = z.object({
  hits: z.array(z.unknown()).default([]),
});

export type BuildHnWhoIsHiringCommentsUrlInput = {
  page?: number;
  hitsPerPage?: number;
  storyId?: number | string;
  query?: string;
};

export type BuildHnWhoIsHiringStoriesUrlInput = {
  page?: number;
  hitsPerPage?: number;
  query?: string;
  now?: Date;
};

export type FetchHnWhoIsHiringLeadCandidatesInput = {
  fetcher?: typeof fetch;
  hitsPerPage?: number;
  storyId?: number | string;
};

const deletedTextPatterns = [/^\[deleted\]$/i, /^\[removed\]$/i, /^deleted$/i, /^removed$/i, /^dead$/i];

const remotePatterns = [
  /\bremote\b/i,
  /\bfully remote\b/i,
  /\bwork from anywhere\b/i,
  /\banywhere\b/i,
  /\bdistributed\b/i,
];

const phoenixPatterns = [/\bphoenix\b/i, /\baz\b/i];
const hybridPatterns = [/\bhybrid\b/i];

const salesEngineeringPatterns = [
  /\bsales engineer(?:ing)?\b/i,
  /\bsolutions engineer(?:ing)?\b/i,
  /\bpre[- ]sales\b/i,
  /\bsolution architect\b/i,
  /\btechnical account manager\b/i,
];

const fdePatterns = [
  /\bforward[- ]deployed engineer\b/i,
  /\bfield engineer\b/i,
  /\bcustomer engineer\b/i,
  /\bimplementation engineer\b/i,
];

const swePatterns = [
  /\bsoftware engineer\b/i,
  /\bfull stack\b/i,
  /\bfrontend engineer\b/i,
  /\bbackend engineer\b/i,
  /\bplatform engineer\b/i,
  /\binfra(?:structure)? engineer\b/i,
  /\bml engineer\b/i,
  /\bmachine learning engineer\b/i,
  /\bsite reliability engineer\b/i,
  /\bsre\b/i,
  /\bengineer\b/i,
  /\bdeveloper\b/i,
  /\bfounding engineer\b/i,
];

const roleSignalPatterns = [
  /\bengineer\b/i,
  /\bdeveloper\b/i,
  /\bdesigner\b/i,
  /\bscientist\b/i,
  /\bresearch\b/i,
  /\bproduct\b/i,
  /\bsales\b/i,
  /\bsupport\b/i,
  /\bops\b/i,
  /\bdevops\b/i,
  /\bqa\b/i,
  /\bsecurity\b/i,
  /\barchitect\b/i,
  /\bmanager\b/i,
  /\blead\b/i,
  /\bintern\b/i,
  /\banalyst\b/i,
  /\bconsultant\b/i,
];

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function stripMarkup(value: string): string {
  return decodeHtmlEntities(
    value
      .replace(/<\/?(?:br|p|div|li|blockquote)[^>]*>/gi, "\n")
      .replace(/<[^>]*>/g, " ")
      .replace(/\r\n?/g, "\n"),
  )
    .split("\n")
    .map(normalizeWhitespace)
    .filter(Boolean)
    .join("\n");
}

function isDeletedText(value: string): boolean {
  return deletedTextPatterns.some((pattern) => pattern.test(value));
}

function splitNonEmpty(value: string, separator: RegExp): string[] {
  return value
    .split(separator)
    .map((part) => normalizeWhitespace(part))
    .filter(Boolean);
}

function firstMeaningfulLine(text: string): string {
  const [line = ""] = text
    .split("\n")
    .map((part) => normalizeWhitespace(part))
    .filter(Boolean);

  return line;
}

function detectLocationType(text: string): HnLocationType {
  if (remotePatterns.some((pattern) => pattern.test(text))) {
    return "remote";
  }

  if (phoenixPatterns.some((pattern) => pattern.test(text))) {
    return "phoenix";
  }

  if (hybridPatterns.some((pattern) => pattern.test(text))) {
    return "hybrid";
  }

  return "other";
}

function detectRoleTrack(roleTitle: string, sourceText: string): HnRoleTrack {
  const text = `${roleTitle} ${sourceText}`;

  if (salesEngineeringPatterns.some((pattern) => pattern.test(text))) {
    return "sales_eng";
  }

  if (fdePatterns.some((pattern) => pattern.test(text))) {
    return "fde";
  }

  if (swePatterns.some((pattern) => pattern.test(text))) {
    return "swe";
  }

  return "other";
}

function looksLikeRoleTitle(roleTitle: string): boolean {
  return roleSignalPatterns.some((pattern) => pattern.test(roleTitle));
}

function isBoundedJobField(value: string, maxLength: number): boolean {
  return value.length > 1
    && value.length <= maxLength
    && !/[\r\n]/.test(value)
    && !/@|https?:\/\//i.test(value);
}

function redactEmailAddresses(value: string): string {
  return value.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email redacted]");
}

function cleanCompany(value: string): string {
  return normalizeWhitespace(value).replace(/^(hiring|we\s+are\s+hiring)[:\-\u2013\u2014]?\s*/i, "");
}

function parsePipeFormat(line: string): { company: string; roleTitle: string } | null {
  const parts = splitNonEmpty(line, /\s*\|\s*/);

  if (parts.length < 2) {
    return null;
  }

  const [company] = parts;
  const roleTitle = parts.slice(1).find(looksLikeRoleTitle);

  return company && roleTitle ? { company, roleTitle } : null;
}

function parseParenDashFormat(line: string): { company: string; roleTitle: string; locationText: string } | null {
  const match = line.match(/^(.+?)\s*\(([^)]+)\)\s*[\-\u2013\u2014]\s*(.+)$/);

  if (!match) {
    return null;
  }

  return {
    company: match[1] ?? "",
    locationText: match[2] ?? "",
    roleTitle: match[3] ?? "",
  };
}

function parseDashFormat(line: string): { company: string; roleTitle: string } | null {
  const match = line.match(/^(.+?)\s*[\-\u2013\u2014]\s*(.+)$/);

  if (!match) {
    return null;
  }

  return {
    company: match[1] ?? "",
    roleTitle: match[2] ?? "",
  };
}

function parseColonFormat(line: string): { company: string; roleTitle: string } | null {
  const match = line.match(/^(.+?)\s*:\s*(.+)$/);

  if (!match) {
    return null;
  }

  return {
    company: match[1] ?? "",
    roleTitle: match[2] ?? "",
  };
}

function parseLeadFromText(text: string):
  | { company: string; roleTitle: string; locationType: HnLocationType }
  | null {
  const headerLine = firstMeaningfulLine(text);

  if (!headerLine || isDeletedText(headerLine)) {
    return null;
  }

  const parsed =
    parsePipeFormat(headerLine) ??
    parseParenDashFormat(headerLine) ??
    parseDashFormat(headerLine) ??
    parseColonFormat(headerLine);

  if (!parsed) {
    return null;
  }

  const company = cleanCompany(parsed.company);
  const roleTitle = normalizeWhitespace(parsed.roleTitle);
  const locationType = detectLocationType(
    "locationText" in parsed ? `${text} ${parsed.locationText}` : text,
  );

  if (
    !company ||
    !roleTitle ||
    !isBoundedJobField(company, 80) ||
    !isBoundedJobField(roleTitle, 120) ||
    isDeletedText(company) ||
    isDeletedText(roleTitle) ||
    !looksLikeRoleTitle(roleTitle)
  ) {
    return null;
  }

  return { company, roleTitle, locationType };
}

function commentSourceUrl(hit: HnCommentHit): string {
  const storyId = hit.story_id?.toString().trim();

  if (storyId) {
    return `https://news.ycombinator.com/item?id=${encodeURIComponent(storyId)}#${encodeURIComponent(hit.objectID)}`;
  }

  return `https://news.ycombinator.com/item?id=${encodeURIComponent(hit.objectID)}`;
}

export function buildHnWhoIsHiringCommentsUrl({
  page = 0,
  hitsPerPage = 500,
  storyId,
  query,
}: BuildHnWhoIsHiringCommentsUrlInput = {}): URL {
  const url = new URL("https://hn.algolia.com/api/v1/search_by_date");
  url.searchParams.set(
    "tags",
    storyId === undefined ? "comment" : `comment,story_${String(storyId).trim()}`,
  );
  url.searchParams.set("page", String(page));
  url.searchParams.set("hitsPerPage", String(hitsPerPage));

  if (storyId !== undefined) {
    return url;
  } else {
    url.searchParams.set("query", query?.trim() || "Who is hiring");
  }

  return url;
}

function monthName(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    timeZone: "UTC",
  }).format(date);
}

function currentWhoIsHiringQuery(now: Date): string {
  return `Ask HN Who is hiring ${monthName(now)} ${now.getUTCFullYear()}`;
}

export function buildHnWhoIsHiringStoriesUrl({
  page = 0,
  hitsPerPage = 10,
  now = new Date(),
  query,
}: BuildHnWhoIsHiringStoriesUrlInput = {}): URL {
  const url = new URL("https://hn.algolia.com/api/v1/search_by_date");
  url.searchParams.set("tags", "story");
  url.searchParams.set("query", query?.trim() || currentWhoIsHiringQuery(now));
  url.searchParams.set("page", String(page));
  url.searchParams.set("hitsPerPage", String(hitsPerPage));

  return url;
}

function isWhoIsHiringStoryTitle(title: string | null | undefined): boolean {
  return /^Ask HN:\s*Who is hiring\?/i.test(title?.trim() ?? "");
}

export function selectLatestHnWhoIsHiringStoryId(
  rawHits: readonly unknown[],
): string | null {
  const hits = rawHits
    .map((hit) => hnStoryHitSchema.safeParse(hit))
    .filter((result) => result.success)
    .map((result) => result.data)
    .filter((hit) => isWhoIsHiringStoryTitle(hit.title))
    .sort((left, right) => (right.created_at_i ?? 0) - (left.created_at_i ?? 0));

  return hits[0]?.objectID ?? null;
}

export function normalizeHnWhoIsHiringCommentHit(
  rawHit: unknown,
): HnWhoIsHiringLeadCandidate | null {
  const hit = hnCommentHitSchema.parse(rawHit);
  const rawSourceText = stripMarkup(hit.comment_text ?? "");

  if (!rawSourceText || isDeletedText(rawSourceText) || isDeletedText(hit.author ?? "")) {
    return null;
  }

  const parsed = parseLeadFromText(rawSourceText);

  if (!parsed) {
    return null;
  }

  return {
    company: parsed.company,
    roleTitle: parsed.roleTitle,
    roleTrack: detectRoleTrack(parsed.roleTitle, rawSourceText),
    locationType: parsed.locationType,
    source: "hn",
    sourceUrl: commentSourceUrl(hit),
    sourceRef: hit.objectID.trim(),
    rawSourceText: redactEmailAddresses(rawSourceText),
  };
}

export function normalizeHnWhoIsHiringCommentHits(
  rawHits: readonly unknown[],
): HnWhoIsHiringLeadCandidate[] {
  return rawHits.flatMap((hit) => {
    const candidate = normalizeHnWhoIsHiringCommentHit(hit);
    return candidate ? [candidate] : [];
  });
}

async function fetchAlgoliaHits(
  url: URL,
  fetcher: typeof fetch,
): Promise<unknown[]> {
  const response = await fetcher(url);

  if (!response.ok) {
    throw new Error(`HN Algolia request failed with ${response.status}`);
  }

  return hnSearchResponseSchema.parse(await response.json()).hits;
}

export async function fetchHnWhoIsHiringLeadCandidates({
  fetcher = fetch,
  hitsPerPage = 1000,
  storyId,
}: FetchHnWhoIsHiringLeadCandidatesInput = {}): Promise<
  HnWhoIsHiringLeadCandidate[]
> {
  const selectedStoryId =
    storyId?.toString().trim() ??
    selectLatestHnWhoIsHiringStoryId(
      await fetchAlgoliaHits(buildHnWhoIsHiringStoriesUrl(), fetcher),
    );

  if (!selectedStoryId) {
    return [];
  }

  const commentHits = await fetchAlgoliaHits(
    buildHnWhoIsHiringCommentsUrl({
      storyId: selectedStoryId,
      hitsPerPage,
    }),
    fetcher,
  );

  return normalizeHnWhoIsHiringCommentHits(commentHits);
}
