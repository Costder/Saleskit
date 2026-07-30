import { z } from "zod";

export type BriefResearchLeadInput = {
  id: string;
  company: string;
  companyDomain: string | null;
  contactName: string | null;
  contactRole: string | null;
  contactEmail: string | null;
  contactXHandle: string | null;
  contactLinkedinUrl: string | null;
  roleTitle: string;
  source: string;
  sourceRef: string;
  sourceUrl: string;
  founderPublicPostUrls?: readonly string[];
};

export type BriefResearchLead = {
  id: string;
  company: string;
  companyDomain: string | null;
  contactName: string | null;
  contactRole: string | null;
  contactEmail: string | null;
  contactXHandle: string | null;
  roleTitle: string;
  source: string;
  sourceRef: string;
  sourceUrl: string;
};

export type BriefResearchCandidateInput = {
  companyDomain: string | null;
  contactLinkedinUrl: string | null;
  contactXHandle: string | null;
  founderPublicPostUrls?: readonly string[];
};

export type BriefResearchSourceKind = "website" | "social_post" | "hn_mention";

export type BriefResearchSource = {
  kind: BriefResearchSourceKind;
  url: string;
  snippet: string;
};

export type BriefResearchPacket = {
  lead: BriefResearchLead;
  sources: BriefResearchSource[];
  generatedAt: string;
};

const MAX_SOURCE_SNIPPET_CHARS = 240;

const hnHitSchema = z.object({
  objectID: z.string().min(1),
  comment_text: z.string().nullable().optional(),
  story_id: z.union([z.string(), z.number()]).nullable().optional(),
  story_title: z.string().nullable().optional(),
  author: z.string().nullable().optional(),
});

const hnSearchResponseSchema = z.object({
  hits: z.array(z.unknown()).default([]),
});

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function stripHtml(value: string): string {
  return normalizeWhitespace(
    decodeHtmlEntities(
      value
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<[^>]*>/g, " ")
        .replace(/\r\n?/g, "\n"),
    ),
  );
}

function capSnippet(value: string): string {
  return value.length <= MAX_SOURCE_SNIPPET_CHARS
    ? value
    : value.slice(0, MAX_SOURCE_SNIPPET_CHARS);
}

function asUrl(value: string): URL | null {
  const trimmed = value.trim();

  if (!trimmed) {
    return null;
  }

  try {
    return new URL(trimmed);
  } catch {
    try {
      return new URL(`https://${trimmed}`);
    } catch {
      return null;
    }
  }
}

function canonicalizeUrl(value: string): string | null {
  const url = asUrl(value);

  if (!url) {
    return null;
  }

  url.hash = "";
  url.search = "";
  return url.toString();
}

function normalizeCompanyDomain(companyDomain: string): string | null {
  const url = asUrl(companyDomain);

  if (!url) {
    return null;
  }

  url.pathname = "/";
  url.search = "";
  url.hash = "";
  return url.toString();
}

function buildSocialProfileUrl(handle: string): string | null {
  const trimmed = handle.trim();

  if (!trimmed) {
    return null;
  }

  if (/^https?:\/\//i.test(trimmed)) {
    return canonicalizeUrl(trimmed);
  }

  if (/^(?:x|twitter)\.com\//i.test(trimmed) || /^(?:www\.)?(?:x|twitter)\.com\//i.test(trimmed)) {
    return canonicalizeUrl(`https://${trimmed.replace(/^https?:\/\//i, "")}`);
  }

  return `https://x.com/${encodeURIComponent(trimmed.replace(/^@/, ""))}`;
}

function sourceKindForUrl(url: string): BriefResearchSourceKind {
  const hostname = new URL(url).hostname.toLowerCase();

  if (hostname === "x.com" || hostname === "www.x.com" || hostname === "twitter.com" || hostname === "www.twitter.com") {
    return "social_post";
  }

  return "website";
}

function sanitizeLead(lead: BriefResearchLeadInput): BriefResearchLead {
  return {
    id: lead.id,
    company: lead.company,
    companyDomain: lead.companyDomain,
    contactName: lead.contactName,
    contactRole: lead.contactRole,
    contactEmail: lead.contactEmail,
    contactXHandle: lead.contactXHandle,
    roleTitle: lead.roleTitle,
    source: lead.source,
    sourceRef: lead.sourceRef,
    sourceUrl: lead.sourceUrl,
  };
}

export function buildBriefResearchCandidateUrls(
  lead: BriefResearchCandidateInput,
): string[] {
  const urls = new Set<string>();
  const homepage = lead.companyDomain ? normalizeCompanyDomain(lead.companyDomain) : null;

  if (homepage) {
    const homepageUrl = new URL(homepage);
    urls.add(homepageUrl.toString());

    const careersUrl = new URL(homepageUrl.toString());
    careersUrl.pathname = "/careers";
    urls.add(careersUrl.toString());

    const aboutUrl = new URL(homepageUrl.toString());
    aboutUrl.pathname = "/about";
    urls.add(aboutUrl.toString());
  }

  const xUrl = lead.contactXHandle ? buildSocialProfileUrl(lead.contactXHandle) : null;

  if (xUrl) {
    urls.add(xUrl);
  }

  for (const postUrl of lead.founderPublicPostUrls ?? []) {
    const canonical = canonicalizeUrl(postUrl);

    if (canonical) {
      urls.add(canonical);
    }
  }

  void lead.contactLinkedinUrl;

  return [...urls];
}

export function buildBriefResearchHnSearchUrl(company: string): string {
  const url = new URL("https://hn.algolia.com/api/v1/search");
  url.searchParams.set("query", company.trim());
  url.searchParams.set("tags", "comment");
  return url.toString();
}

function normalizeWebSourceText(body: string): string {
  return capSnippet(stripHtml(body));
}

export async function fetchBriefResearchWebSources(
  urls: readonly string[],
  {
    fetcher = fetch,
  }: {
    fetcher?: typeof fetch;
  } = {},
): Promise<BriefResearchSource[]> {
  const results = await Promise.all(
    urls.map(async (url) => {
      try {
        const response = await fetcher(url);

        if (!response.ok) {
          return null;
        }

        const text = normalizeWebSourceText(await response.text());

        if (!text) {
          return null;
        }

        return {
          kind: sourceKindForUrl(url),
          url,
          snippet: text,
        } satisfies BriefResearchSource;
      } catch {
        return null;
      }
    }),
  );

  return results.flatMap((result) => (result ? [result] : []));
}

export function normalizeBriefResearchHnHits(
  rawHits: readonly unknown[],
): BriefResearchSource[] {
  return rawHits.flatMap((hit) => {
    const parsed = hnHitSchema.safeParse(hit);

    if (!parsed.success) {
      return [];
    }

    const textParts = [
      parsed.data.story_title?.trim(),
      parsed.data.author?.trim(),
      stripHtml(parsed.data.comment_text ?? ""),
    ].filter(Boolean) as string[];

    const snippet = capSnippet(normalizeWhitespace(textParts.join(" | ")));

    if (!snippet) {
      return [];
    }

    const storyId = parsed.data.story_id?.toString().trim();
    const sourceUrl = storyId
      ? `https://news.ycombinator.com/item?id=${encodeURIComponent(storyId)}#${encodeURIComponent(parsed.data.objectID)}`
      : `https://news.ycombinator.com/item?id=${encodeURIComponent(parsed.data.objectID)}`;

    return [
      {
        kind: "hn_mention",
        url: sourceUrl,
        snippet,
      },
    ];
  });
}

async function fetchBriefResearchHnSources(
  company: string,
  {
    fetcher = fetch,
  }: {
    fetcher?: typeof fetch;
  } = {},
): Promise<BriefResearchSource[]> {
  try {
    const response = await fetcher(buildBriefResearchHnSearchUrl(company));

    if (!response.ok) {
      return [];
    }

    const data = hnSearchResponseSchema.parse(await response.json());
    return normalizeBriefResearchHnHits(data.hits);
  } catch {
    return [];
  }
}

export async function buildBriefResearchPacket({
  lead,
  fetcher = fetch,
  now = new Date(),
}: {
  lead: BriefResearchLeadInput;
  fetcher?: typeof fetch;
  now?: Date;
}): Promise<BriefResearchPacket> {
  const webSources = await fetchBriefResearchWebSources(
    buildBriefResearchCandidateUrls(lead),
    { fetcher },
  );
  const hnSources = await fetchBriefResearchHnSources(lead.company, { fetcher });

  return {
    lead: sanitizeLead(lead),
    sources: [...webSources, ...hnSources],
    generatedAt: now.toISOString(),
  };
}
