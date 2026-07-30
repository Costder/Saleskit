import { describe, expect, test, vi } from "vitest";
import { buildDraft } from "./drafter";

const lead = {
  id: "8fcd6268-8fd6-4e7b-8772-1b9a102c3b46",
  company: "Acme AI",
  companyDomain: "acme.example",
  contactName: "Avery",
  contactRole: "Head of AI",
  contactEmail: "avery@acme.example",
  roleTitle: "Forward Deployed Engineer",
  source: "hn",
  sourceRef: "comment-1",
  sourceUrl: "https://news.ycombinator.com/item?id=1",
};

describe("drafter", () => {
  test("returns a validated short value bump for sequence step 3", async () => {
    const result = await buildDraft({
      callDraftModel: vi.fn(async () => ({
        subject: "A concrete eval visibility idea",
        body: "I noticed Acme is hiring for field-facing agent infrastructure work. I built a compact eval visibility prototype that could make buyer-facing demos easier to trust. Would Tue 10:30 or Wed 2:00 be useful to compare notes?",
      })),
      input: {
        lead,
        priorTouches: [],
        sequenceStep: 3,
      },
    });

    expect(result).toMatchObject({
      status: "ready",
      channel: "email",
      sequenceStep: 3,
    });
  });

  test("passes through needs_research instead of accepting a generic teardown", async () => {
    const result = await buildDraft({
      callDraftModel: vi.fn(async () => ({
        needs_research: true,
        risk_notes: "The source does not describe Acme's product enough for a specific observation.",
      })),
      input: {
        lead,
        priorTouches: [],
        sequenceStep: 1,
      },
    });

    expect(result).toEqual({
      status: "needs_research",
      riskNotes: "The source does not describe Acme's product enough for a specific observation.",
    });
  });

  test("rejects teardown emails outside the required word range", async () => {
    await expect(
      buildDraft({
        callDraftModel: vi.fn(async () => ({
          subject: "An eval visibility idea",
          body: "Acme should make evals visible.",
        })),
        input: {
          lead,
          priorTouches: [],
          sequenceStep: 1,
        },
      }),
    ).rejects.toThrow("75 to 125 words");
  });
});
