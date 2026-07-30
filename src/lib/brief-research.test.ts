import { describe, expect, test, vi } from "vitest";
import {
  buildBriefResearchCandidateUrls,
  buildBriefResearchHnSearchUrl,
  buildBriefResearchPacket,
  fetchBriefResearchWebSources,
  normalizeBriefResearchHnHits,
} from "./brief-research";

describe("brief research helpers", () => {
  test("builds candidate URLs without LinkedIn and includes homepage, careers, about, and public X", () => {
    expect(
      buildBriefResearchCandidateUrls({
        companyDomain: "acme.com",
        contactXHandle: "@acmefounder",
        contactLinkedinUrl: "https://linkedin.com/in/hidden",
      }),
    ).toEqual([
      "https://acme.com/",
      "https://acme.com/careers",
      "https://acme.com/about",
      "https://x.com/acmefounder",
    ]);
  });

  test("builds an HN Algolia query URL for the company name", () => {
    expect(buildBriefResearchHnSearchUrl("Acme AI")).toBe(
      "https://hn.algolia.com/api/v1/search?query=Acme+AI&tags=comment",
    );
  });

  test("strips html and caps each fetched web snippet deterministically", async () => {
    const fetcher = vi.fn(async () =>
      new Response(
        `<html><head><style>body{color:red}</style><script>bad()</script></head><body><main>Hello <b>world</b> ${"x".repeat(
          500,
        )}</main></body></html>`,
        { status: 200 },
      ),
    );

    const sources = await fetchBriefResearchWebSources(
      ["https://acme.com/"],
      { fetcher },
    );

    expect(sources).toHaveLength(1);
    expect(sources[0]).toMatchObject({
      url: "https://acme.com/",
      kind: "website",
    });
    expect(sources[0]?.snippet).toContain("Hello world");
    expect(sources[0]?.snippet).not.toContain("<");
    expect(sources[0]?.snippet).not.toContain("bad()");
    expect(sources[0]?.snippet).not.toContain("body{color:red}");
    expect(sources[0]?.snippet.length).toBeLessThanOrEqual(240);
  });

  test("normalizes HN Algolia hits into compact sourced snippets", () => {
    expect(
      normalizeBriefResearchHnHits([
        {
          objectID: "123",
          comment_text: "We use <b>Acme</b> every day.",
          story_title: "Ask HN: Who is hiring?",
          author: "ada",
          story_id: 456,
        },
      ]),
    ).toEqual([
      {
        kind: "hn_mention",
        url: "https://news.ycombinator.com/item?id=456#".concat("123"),
        snippet: "Ask HN: Who is hiring? | ada | We use Acme every day.",
      },
    ]);
  });

  test("builds a packet with only sourced snippets and no LinkedIn data", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = input.toString();

      if (url === "https://acme.com/") {
        return new Response("<html><body>Home <b>overview</b></body></html>", {
          status: 200,
        });
      }

      if (url === "https://acme.com/careers") {
        return new Response("<html><body>Careers page</body></html>", {
          status: 200,
        });
      }

      if (url === "https://acme.com/about") {
        return new Response("<html><body>About page</body></html>", {
          status: 200,
        });
      }

      if (url === "https://x.com/acmefounder") {
        return new Response("<html><body>Founder post</body></html>", {
          status: 200,
        });
      }

      if (url === "https://x.com/founder/status/1") {
        return new Response("<html><body>Public founder post</body></html>", {
          status: 200,
        });
      }

      if (url.startsWith("https://hn.algolia.com/api/v1/search")) {
        return new Response(
          JSON.stringify({
            hits: [
              {
                objectID: "abc",
                comment_text: "People mention Acme in HN comments.",
                story_title: "Ask HN: Who is hiring?",
                author: "sam",
                story_id: 999,
              },
            ],
          }),
          { status: 200 },
        );
      }

      throw new Error(`unexpected fetch ${url}`);
    });

    const packet = await buildBriefResearchPacket({
      lead: {
        id: "lead-1",
        company: "Acme AI",
        companyDomain: "acme.com",
        contactName: "Ada Lovelace",
        contactRole: "Founder",
        contactEmail: "ada@acme.com",
        contactXHandle: "@acmefounder",
        contactLinkedinUrl: "https://linkedin.com/in/hidden",
        roleTitle: "Founding Engineer",
        source: "hn",
        sourceRef: "123",
        sourceUrl: "https://news.ycombinator.com/item?id=123",
        founderPublicPostUrls: ["https://x.com/founder/status/1"],
      },
      fetcher,
      now: new Date("2026-07-09T12:34:56.000Z"),
    });

    expect(packet.generatedAt).toBe("2026-07-09T12:34:56.000Z");
    expect(packet.lead).toEqual({
      id: "lead-1",
      company: "Acme AI",
      companyDomain: "acme.com",
      contactName: "Ada Lovelace",
      contactRole: "Founder",
      contactEmail: "ada@acme.com",
      contactXHandle: "@acmefounder",
      roleTitle: "Founding Engineer",
      source: "hn",
      sourceRef: "123",
      sourceUrl: "https://news.ycombinator.com/item?id=123",
    });
    expect("contactLinkedinUrl" in packet.lead).toBe(false);
    expect(packet.sources).toHaveLength(6);
    expect(packet.sources.map((source) => source.url)).toEqual([
      "https://acme.com/",
      "https://acme.com/careers",
      "https://acme.com/about",
      "https://x.com/acmefounder",
      "https://x.com/founder/status/1",
      "https://news.ycombinator.com/item?id=999#".concat("abc"),
    ]);
    expect(packet.sources.every((source) => !source.snippet.includes("<"))).toBe(
      true,
    );
    expect(packet.sources.every((source) => source.snippet.length <= 240)).toBe(
      true,
    );
  });
});
