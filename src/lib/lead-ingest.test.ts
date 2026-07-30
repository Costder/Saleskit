import { describe, expect, test, vi } from "vitest";
import {
  normalizeLeadCandidate,
  upsertLeadCandidates,
  type IngestLeadCandidate,
} from "./lead-ingest";

const baseCandidate: IngestLeadCandidate = {
  company: " production ",
  roleTitle: " Forward Deployed Engineer ",
  source: "hn",
  sourceRef: " Comment-123 ",
  sourceUrl: " https://news.ycombinator.com/item?id=123 ",
};

describe("lead ingest", () => {
  test("normalizes candidate fields for stable source/source_ref dedupe", () => {
    expect(normalizeLeadCandidate(baseCandidate)).toEqual(
      expect.objectContaining({
        company: "production",
        roleTitle: "Forward Deployed Engineer",
        source: "hn",
        sourceRef: "comment-123",
        sourceUrl: "https://news.ycombinator.com/item?id=123",
        roleTrack: "other",
        locationType: "other",
      }),
    );
  });

  test("rejects candidates without required lead fields", () => {
    expect(() =>
      normalizeLeadCandidate({
        ...baseCandidate,
        company: " ",
      }),
    ).toThrow("company is required");

    expect(() =>
      normalizeLeadCandidate({
        ...baseCandidate,
        sourceRef: " ",
      }),
    ).toThrow("sourceRef is required");
  });

  test("upserts candidates with on-conflict dedupe", async () => {
    const returning = vi.fn(async () => [{ id: "lead-1" }]);
    const onConflictDoNothing = vi.fn(() => ({ returning }));
    const values = vi.fn(() => ({ onConflictDoNothing }));
    const insert = vi.fn(() => ({ values }));
    const db = { insert };

    const result = await upsertLeadCandidates(db as never, [baseCandidate]);

    expect(result.itemsProcessed).toBe(1);
    expect(values).toHaveBeenCalledWith([
      expect.objectContaining({
        company: "production",
        roleTitle: "Forward Deployed Engineer",
        source: "hn",
        sourceRef: "comment-123",
      }),
    ]);
    expect(onConflictDoNothing).toHaveBeenCalledWith({
      target: expect.any(Array),
    });
  });
});
