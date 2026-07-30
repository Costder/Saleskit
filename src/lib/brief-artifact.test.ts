import { describe, expect, test } from "vitest";
import {
  briefIsStale,
  validateBriefArtifact,
  type BriefArtifactInput,
} from "./brief-artifact";

const validBrief: BriefArtifactInput = {
  bodyMd: [
    "## Company snapshot",
    "Acme builds eval tooling for agent teams. [1]",
    "## The person",
    "The hiring contact leads applied AI. [2]",
    "## Likely pain",
    "They need trustworthy demos with visible permissions. [1]",
    "## Questions",
    "- Where do demos lose buyer trust today?",
    "- Which evals are visible to customers?",
    "- What should a field engineer prove in week one?",
    "## I built the thing you need",
    "the candidate has built agent tooling with permissions and eval coverage.",
    "## Comp and context flags",
    "Remote-friendly role with early-stage ambiguity.",
  ].join("\n"),
  sources: ["https://acme.example", "https://news.ycombinator.com/item?id=1"],
};

describe("brief artifacts", () => {
  test("accepts one-page sourced briefs with required sections and 3 questions", () => {
    expect(validateBriefArtifact(validBrief)).toEqual({
      bodyMd: validBrief.bodyMd,
      sources: validBrief.sources,
    });
  });

  test("rejects briefs missing required sections", () => {
    expect(() =>
      validateBriefArtifact({
        ...validBrief,
        bodyMd: "## Company snapshot\nOnly one section.",
      }),
    ).toThrow("brief is missing required section: the person");
  });

  test("rejects generic or wrongly sized question lists", () => {
    expect(() =>
      validateBriefArtifact({
        ...validBrief,
        bodyMd: validBrief.bodyMd.replace(
          "- What should a field engineer prove in week one?",
          "",
        ),
      }),
    ).toThrow("brief must include exactly 3 questions");
  });

  test("rejects briefs with unused source URLs and no inline source markers", () => {
    expect(() =>
      validateBriefArtifact({
        ...validBrief,
        bodyMd: validBrief.bodyMd.replaceAll(/\s+\[[12]\]/g, ""),
      }),
    ).toThrow("brief must cite at least one source marker");
  });

  test("rejects source markers without matching source URLs", () => {
    expect(() =>
      validateBriefArtifact({
        ...validBrief,
        bodyMd: validBrief.bodyMd.replace("[2]", "[3]"),
      }),
    ).toThrow("brief cites source marker without matching source");
  });

  test("rejects source URLs that are not cited by body markers", () => {
    expect(() =>
      validateBriefArtifact({
        ...validBrief,
        bodyMd: validBrief.bodyMd.replaceAll("[2]", "[1]"),
      }),
    ).toThrow("brief source URL is not cited");
  });

  test("marks briefs stale after 14 days", () => {
    expect(
      briefIsStale({
        generatedAt: new Date("2026-07-01T00:00:00.000Z"),
        now: new Date("2026-07-15T00:00:00.000Z"),
      }),
    ).toBe(true);
    expect(
      briefIsStale({
        generatedAt: new Date("2026-07-01T00:00:00.000Z"),
        now: new Date("2026-07-14T23:59:59.000Z"),
      }),
    ).toBe(false);
  });
});
