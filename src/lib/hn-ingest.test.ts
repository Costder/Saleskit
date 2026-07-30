import { describe, expect, test, vi } from "vitest";
import {
  buildHnWhoIsHiringStoriesUrl,
  buildHnWhoIsHiringCommentsUrl,
  fetchHnWhoIsHiringLeadCandidates,
  normalizeHnWhoIsHiringCommentHit,
  normalizeHnWhoIsHiringCommentHits,
  selectLatestHnWhoIsHiringStoryId,
} from "./hn-ingest";

describe("HN Who-is-Hiring ingest helpers", () => {
  test("builds a deterministic Algolia stories URL", () => {
    const url = buildHnWhoIsHiringStoriesUrl({
      page: 1,
      hitsPerPage: 10,
      now: new Date("2026-07-09T00:00:00Z"),
    });

    expect(url.origin + url.pathname).toBe(
      "https://hn.algolia.com/api/v1/search_by_date",
    );
    expect(url.searchParams.get("tags")).toBe("story");
    expect(url.searchParams.get("query")).toBe(
      "Ask HN Who is hiring July 2026",
    );
    expect(url.searchParams.get("page")).toBe("1");
    expect(url.searchParams.get("hitsPerPage")).toBe("10");
  });

  test("builds a deterministic Algolia comments URL", () => {
    const url = buildHnWhoIsHiringCommentsUrl({
      page: 2,
      hitsPerPage: 250,
    });

    expect(url.origin + url.pathname).toBe(
      "https://hn.algolia.com/api/v1/search_by_date",
    );
    expect(url.searchParams.get("tags")).toBe("comment");
    expect(url.searchParams.get("query")).toBe("Who is hiring");
    expect(url.searchParams.get("page")).toBe("2");
    expect(url.searchParams.get("hitsPerPage")).toBe("250");
  });

  test("uses a story id as the exact-thread filter when provided", () => {
    const url = buildHnWhoIsHiringCommentsUrl({
      storyId: 12345678,
      hitsPerPage: 1000,
    });

    expect(url.searchParams.get("query")).toBeNull();
    expect(url.searchParams.get("tags")).toBe("comment,story_12345678");
    expect(url.searchParams.get("hitsPerPage")).toBe("1000");
  });

  test("normalizes a pipe-delimited comment into a lead candidate", () => {
    const candidate = normalizeHnWhoIsHiringCommentHit({
      objectID: "42899123",
      story_id: 987654,
      comment_text:
        "Acme Robotics | Senior Software Engineer | Remote | TS, Postgres, and APIs",
    });

    expect(candidate).toEqual({
      company: "Acme Robotics",
      roleTitle: "Senior Software Engineer",
      roleTrack: "swe",
      locationType: "remote",
      source: "hn",
      sourceUrl: "https://news.ycombinator.com/item?id=987654#".concat(
        "42899123",
      ),
      sourceRef: "42899123",
      rawSourceText:
        "Acme Robotics | Senior Software Engineer | Remote | TS, Postgres, and APIs",
    });
  });

  test("normalizes a parenthetical dash format and infers the right track", () => {
    const candidate = normalizeHnWhoIsHiringCommentHit({
      objectID: "555",
      story_id: 111,
      comment_text: "Beacon AI (Phoenix) - Forward Deployed Engineer",
    });

    expect(candidate?.company).toBe("Beacon AI");
    expect(candidate?.roleTitle).toBe("Forward Deployed Engineer");
    expect(candidate?.roleTrack).toBe("fde");
    expect(candidate?.locationType).toBe("phoenix");
  });

  test("skips deleted or empty comments and non-job noise", () => {
    expect(
      normalizeHnWhoIsHiringCommentHit({
        objectID: "1",
        comment_text: "[deleted]",
      }),
    ).toBeNull();

    expect(
      normalizeHnWhoIsHiringCommentHit({
        objectID: "2",
        comment_text: "Nice!",
      }),
    ).toBeNull();

    expect(
      normalizeHnWhoIsHiringCommentHit({
        objectID: "3",
        comment_text: "",
      }),
    ).toBeNull();

    expect(
      normalizeHnWhoIsHiringCommentHit({
        objectID: "4",
        comment_text: "I applied last month - still have not heard back from anyone.",
      }),
    ).toBeNull();
  });

  test("uses only the job-shaped header and redacts emails from stored source context", () => {
    const candidate = normalizeHnWhoIsHiringCommentHit({
      objectID: "privacy-1",
      comment_text: "<p>Northstar | Remote | Solutions Engineer</p><p>Email careers@northstar.example for details.</p>",
    });

    expect(candidate).toMatchObject({
      company: "Northstar",
      roleTitle: "Solutions Engineer",
      rawSourceText: "Northstar | Remote | Solutions Engineer\nEmail [email redacted] for details.",
    });
  });

  test("falls back to the comment object id for sourceRef and permalink when story id is missing", () => {
    const candidate = normalizeHnWhoIsHiringCommentHit({
      objectID: "comment-abc",
      comment_text: "Northstar | Solutions Engineer | Hybrid",
    });

    expect(candidate).toMatchObject({
      sourceRef: "comment-abc",
      sourceUrl: "https://news.ycombinator.com/item?id=comment-abc",
      roleTrack: "sales_eng",
    });
  });

  test("filters arrays of hits in one pass", () => {
    const candidates = normalizeHnWhoIsHiringCommentHits([
      {
        objectID: "keep-1",
        comment_text: "Nova Labs | Platform Engineer | Remote",
      },
      {
        objectID: "skip-1",
        comment_text: "upvoted",
      },
      {
        objectID: "keep-2",
        comment_text: "Northwind (Remote) - Solutions Engineer",
      },
    ]);

    expect(candidates).toHaveLength(2);
    expect(candidates.map((candidate) => candidate.company)).toEqual([
      "Nova Labs",
      "Northwind",
    ]);
  });

  test("selects the latest Ask HN Who-is-Hiring story id", () => {
    expect(
      selectLatestHnWhoIsHiringStoryId([
        {
          objectID: "old",
          title: "Ask HN: Who is hiring? (June 2026)",
          created_at_i: 1,
        },
        {
          objectID: "new",
          title: "Ask HN: Who is hiring? (July 2026)",
          created_at_i: 2,
        },
        {
          objectID: "noise",
          title: "Show HN: Hiring board",
          created_at_i: 3,
        },
      ]),
    ).toBe("new");
  });

  test("fetches the latest story comments and returns normalized candidates", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = input.toString();

      if (url.includes("tags=story")) {
        return Response.json({
          hits: [
            {
              objectID: "story-1",
              title: "Ask HN: Who is hiring? (July 2026)",
              created_at_i: 2,
            },
          ],
        });
      }

      return Response.json({
        hits: [
          {
            objectID: "comment-1",
            story_id: "story-1",
            comment_text: "Acme | Software Engineer | Remote",
          },
          {
            objectID: "comment-2",
            story_id: "story-1",
            comment_text: "Nice thread",
          },
        ],
      });
    });

    const candidates = await fetchHnWhoIsHiringLeadCandidates({ fetcher });

    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({
      company: "Acme",
      roleTitle: "Software Engineer",
      source: "hn",
      sourceRef: "comment-1",
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[1]?.[0]?.toString()).toContain(
      "tags=comment%2Cstory_story-1",
    );
  });
});
