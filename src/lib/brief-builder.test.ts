import { describe, expect, test, vi } from "vitest";
import { buildBriefFromResearchPacket, type BriefLlmResult } from "./brief-builder";
import type { BriefResearchPacket } from "./brief-research";

const packet: BriefResearchPacket = {
  generatedAt: "2026-07-09T12:00:00.000Z",
  lead: {
    id: "8fcd6268-8fd6-4e7b-8772-1b9a102c3b46",
    company: "Acme AI",
    companyDomain: "acme.com",
    contactName: "Ada Lovelace",
    contactRole: "Founder",
    contactEmail: "ada@acme.com",
    contactXHandle: "@ada",
    roleTitle: "Forward Deployed Engineer",
    source: "hn",
    sourceRef: "comment-1",
    sourceUrl: "https://news.ycombinator.com/item?id=1",
  },
  sources: [
    {
      kind: "website",
      url: "https://acme.com/",
      snippet: "Acme builds eval tooling for agent teams.",
    },
  ],
};

const validResult: BriefLlmResult = {
  body_md: [
    "## Company snapshot",
    "Acme builds eval tooling for agent teams. [1]",
    "## The person",
    "Ada leads the company. [1]",
    "## Likely pain",
    "They likely need trustworthy demos. [1]",
    "## Questions",
    "- Where do demos lose buyer trust today?",
    "- Which evals are visible to customers?",
    "- What should a field engineer prove in week one?",
    "## I built the thing you need",
    "the candidate has built agent tooling with permissions and eval coverage.",
    "## Comp and context flags",
    "No compensation was found in the supplied sources.",
  ].join("\n"),
  sources: ["https://acme.com/"],
};

describe("brief builder", () => {
  test("returns needs_research without calling an LLM when no sources exist", async () => {
    const callBriefModel = vi.fn();

    const result = await buildBriefFromResearchPacket({
      packet: { ...packet, sources: [] },
      callBriefModel,
    });

    expect(result).toEqual({
      status: "needs_research",
      riskNotes: "No source snippets were available for this lead.",
    });
    expect(callBriefModel).not.toHaveBeenCalled();
  });

  test("validates a sourced brief artifact from the LLM", async () => {
    const result = await buildBriefFromResearchPacket({
      packet,
      callBriefModel: vi.fn(async () => validResult),
    });

    expect(result).toEqual({
      status: "ready",
      bodyMd: validResult.body_md,
      sources: ["https://acme.com/"],
      generatedAt: new Date("2026-07-09T12:00:00.000Z"),
    });
  });

  test("passes through model needs_research decisions", async () => {
    const result = await buildBriefFromResearchPacket({
      packet,
      callBriefModel: vi.fn(async () => ({
        needs_research: true,
        risk_notes: "The fetched pages do not describe the product.",
      })),
    });

    expect(result).toEqual({
      status: "needs_research",
      riskNotes: "The fetched pages do not describe the product.",
    });
  });
});
