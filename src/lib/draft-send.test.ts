import { describe, expect, test, vi } from "vitest";
import { buildSentDraftPlan, markDraftSent } from "./draft-send";
import type { Qualification } from "./types";

const qualification: Qualification = {
  buyer: { value: true, note: "Founder owns the decision." },
  fit: { value: true, note: "Strong technical overlap." },
  pain: { value: true, note: "Hiring for an active problem." },
  timing: { value: false, note: "No stated deadline." },
};

const baseLead = {
  id: "6dd85922-a8f1-4dcb-a2f2-e20b2af0a308",
  nextTouchDate: null,
  qualification,
  reviveAt: null,
  reviveCount: 0,
  score: 8,
  sequenceStep: 0,
  stage: "qualified" as const,
};

const now = new Date("2026-07-10T15:00:00.000Z");
const offsets = [0, 3, 8, 18];

describe("buildSentDraftPlan", () => {
  test("starts the sequence only after the user logs the first sent touch", () => {
    const plan = buildSentDraftPlan({
      draft: { sequenceStep: 1 },
      lead: baseLead,
      now,
      offsets,
    });

    expect(plan.lead).toEqual({
      nextTouchDate: "2026-07-13",
      reviveAt: null,
      sequenceStep: 1,
      stage: "in_sequence",
    });
    expect(plan.event?.metadata).toMatchObject({
      from: "qualified",
      reason: "draft_approved",
      to: "in_sequence",
    });
  });

  test("advances a follow-up and schedules the configured next touch", () => {
    const plan = buildSentDraftPlan({
      draft: { sequenceStep: 2 },
      lead: { ...baseLead, sequenceStep: 1, stage: "in_sequence" },
      now,
      offsets,
    });

    expect(plan).toEqual({
      event: null,
      lead: {
        nextTouchDate: "2026-07-18",
        reviveAt: null,
        sequenceStep: 2,
        stage: "in_sequence",
      },
    });
  });

  test("closes the sequence after the fourth logged touch and schedules revival", () => {
    const plan = buildSentDraftPlan({
      draft: { sequenceStep: 4 },
      lead: { ...baseLead, sequenceStep: 3, stage: "in_sequence" },
      now,
      offsets,
    });

    expect(plan.lead).toEqual({
      nextTouchDate: null,
      reviveAt: "2026-08-24",
      sequenceStep: 4,
      stage: "closed_lost",
    });
    expect(plan.event?.metadata).toMatchObject({
      reason: "close_lost",
      to: "closed_lost",
    });
  });

  test("rejects a draft that does not follow the lead's current sequence state", () => {
    expect(() =>
      buildSentDraftPlan({
        draft: { sequenceStep: 3 },
        lead: { ...baseLead, sequenceStep: 1, stage: "in_sequence" },
        now,
        offsets,
      }),
    ).toThrow("not the next eligible sequence touch");
  });
});

describe("markDraftSent", () => {
  test("rolls back when a concurrent lead update invalidates the expected stage and step", async () => {
    const selectResults = [
      [
        {
          channel: "email",
          id: "8fcd6268-8fd6-4e7b-8772-1b9a102c3b46",
          leadId: "6dd85922-a8f1-4dcb-a2f2-e20b2af0a308",
          sequenceStep: 1,
          status: "pending_review",
        },
      ],
      [
        {
          ...baseLead,
          stageChangedAt: now,
        },
      ],
      [
        {
          dailySendCap: 8,
          sequenceDayOffsets: { step1: 0, step2: 3, step3: 8, step4: 18 },
        },
      ],
    ];
    const select = vi.fn(() => {
      const result = selectResults.shift() ?? [];
      const limit = vi.fn(async () => result);
      const where = vi.fn(() => ({ limit }));
      const from = vi.fn(() => ({ limit, where }));
      return { from };
    });
    const returningDraft = vi.fn(async () => [{ id: "draft-1" }]);
    const returningLead = vi.fn(async () => []);
    const update = vi
      .fn()
      .mockImplementationOnce(() => ({ set: () => ({ where: () => ({ returning: returningDraft }) }) }))
      .mockImplementationOnce(() => ({ set: () => ({ where: () => ({ returning: returningLead }) }) }));
    const insert = vi.fn(() => ({ values: vi.fn(async () => undefined) }));
    const db = {
      insert,
      select,
      transaction: async function (
        this: unknown,
        work: (tx: unknown) => Promise<unknown>,
      ) {
        expect(this).toBe(db);
        return work(this);
      },
      update,
    };

    await expect(
      markDraftSent(
        db as never,
        {
          body: "A manually edited, valid outreach note.",
          draftId: "8fcd6268-8fd6-4e7b-8772-1b9a102c3b46",
          subject: "A specific thought",
        },
        now,
      ),
    ).rejects.toThrow("Lead changed before the sent touch could advance cadence");
    expect(returningLead).toHaveBeenCalledTimes(1);
  });
});
