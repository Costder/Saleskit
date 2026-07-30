import { beforeEach, describe, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  currentUser: vi.fn(),
  discardDraft: vi.fn(),
  getDb: vi.fn(() => ({ db: true })),
  markDraftSent: vi.fn(),
  parseDraftSendInput: vi.fn((input) => input),
  revalidatePath: vi.fn(),
  upsertLeadCandidates: vi.fn(),
}));

vi.mock("@clerk/nextjs/server", () => ({
  currentUser: mocks.currentUser,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

vi.mock("@/db/client", () => ({
  getDb: mocks.getDb,
}));

vi.mock("@/lib/draft-send", () => ({
  discardDraft: mocks.discardDraft,
  markDraftSent: mocks.markDraftSent,
  parseDraftSendInput: mocks.parseDraftSendInput,
}));

vi.mock("@/lib/lead-ingest", () => ({
  upsertLeadCandidates: mocks.upsertLeadCandidates,
}));

import {
  addLeadNoteAction,
  createManualLeadAction,
  markDraftSentAction,
  updateRelationshipMilestoneAction,
} from "./actions";
import { initialDraftActionState } from "./action-state";

const draftId = "8fcd6268-8fd6-4e7b-8772-1b9a102c3b46";
const leadId = "1bb1c88f-0db8-446a-a6ea-e01af5cc4e04";

function sentFormData() {
  const formData = new FormData();
  formData.set("body", "the candidate can help turn technical buyer feedback into product decisions.");
  formData.set("draftId", draftId);
  formData.set("subject", "A thought on customer feedback");
  return formData;
}

describe("markDraftSentAction", () => {
  beforeEach(() => {
    process.env.ALLOWED_USER_EMAIL = "candidate@example.com";
    mocks.currentUser.mockReset();
    mocks.currentUser.mockResolvedValue({
      primaryEmailAddress: { emailAddress: "candidate@example.com" },
    });
    mocks.markDraftSent.mockReset();
    mocks.markDraftSent.mockResolvedValue({
      alreadySent: false,
      dailyCapWarning: null,
      leadId,
    });
    mocks.parseDraftSendInput.mockClear();
    mocks.revalidatePath.mockClear();
    mocks.upsertLeadCandidates.mockReset();
    mocks.upsertLeadCandidates.mockResolvedValue({ itemsProcessed: 1 });
  });

  test("requires an authenticated allowlisted user", async () => {
    mocks.currentUser.mockResolvedValueOnce(null);

    await expect(markDraftSentAction(initialDraftActionState, sentFormData())).resolves.toEqual({
      message: "Sign in is required to update a draft.",
      status: "error",
    });
    expect(mocks.markDraftSent).not.toHaveBeenCalled();
  });

  test("records user-edited content and revalidates all affected surfaces", async () => {
    await expect(markDraftSentAction(initialDraftActionState, sentFormData())).resolves.toEqual({
      message: "Sent touch logged and cadence advanced.",
      status: "success",
    });

    expect(mocks.parseDraftSendInput).toHaveBeenCalledWith({
      body: "the candidate can help turn technical buyer feedback into product decisions.",
      draftId,
      subject: "A thought on customer feedback",
    });
    expect(mocks.markDraftSent).toHaveBeenCalledWith(
      { db: true },
      expect.objectContaining({ draftId }),
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/pipeline");
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/leads/${leadId}`);
  });

  test("returns the non-blocking daily-cap warning after the touch is logged", async () => {
    mocks.markDraftSent.mockResolvedValueOnce({
      alreadySent: false,
      dailyCapWarning: "Daily cap is 8; 9 sends are now logged today.",
      leadId,
    });

    await expect(markDraftSentAction(initialDraftActionState, sentFormData())).resolves.toEqual({
      message: "Daily cap is 8; 9 sends are now logged today.",
      status: "warning",
    });
  });
});

describe("createManualLeadAction", () => {
  beforeEach(() => {
    process.env.ALLOWED_USER_EMAIL = "candidate@example.com";
    mocks.currentUser.mockReset();
    mocks.currentUser.mockResolvedValue({
      primaryEmailAddress: { emailAddress: "candidate@example.com" },
    });
    mocks.revalidatePath.mockClear();
    mocks.upsertLeadCandidates.mockReset();
    mocks.upsertLeadCandidates.mockResolvedValue({ itemsProcessed: 1 });
  });

  test("creates an idempotent manual lead through the shared ingest path", async () => {
    const formData = new FormData();
    formData.set("company", "Acme AI");
    formData.set("roleTitle", "Forward Deployed Engineer");
    formData.set("roleTrack", "fde");
    formData.set("sourceUrl", "https://acme.example/jobs/1");

    await expect(createManualLeadAction(initialDraftActionState, formData)).resolves.toEqual({
      message: "Lead added and queued for scoring.",
      status: "success",
    });
    expect(mocks.upsertLeadCandidates).toHaveBeenCalledWith(
      { db: true },
      [
        expect.objectContaining({
          company: "Acme AI",
          roleTrack: "fde",
          source: "manual",
          sourceRef: "https://acme.example/jobs/1",
        }),
      ],
    );
  });
});

describe("addLeadNoteAction", () => {
  beforeEach(() => {
    process.env.ALLOWED_USER_EMAIL = "candidate@example.com";
    mocks.currentUser.mockReset();
    mocks.currentUser.mockResolvedValue({
      primaryEmailAddress: { emailAddress: "candidate@example.com" },
    });
    mocks.revalidatePath.mockClear();
  });

  test("preserves the database receiver when writing inside a transaction", async () => {
    const values = vi.fn(async () => undefined);
    const db = {
      insert: vi.fn(() => ({ values })),
      select: vi.fn(() => ({
        from: vi.fn(() => ({
          where: vi.fn(() => ({
            limit: vi.fn(async () => [{ id: leadId }]),
          })),
        })),
      })),
      transaction: async function (
        this: unknown,
        work: (tx: unknown) => Promise<unknown>,
      ) {
        expect(this).toBe(db);
        return work(this);
      },
    };
    mocks.getDb.mockReturnValue(db as never);
    const formData = new FormData();
    formData.set("body", "Confirmed the next interview preparation step.");
    formData.set("leadId", leadId);

    await expect(addLeadNoteAction(initialDraftActionState, formData)).resolves.toEqual({
      message: "Note added.",
      status: "success",
    });

    expect(values).toHaveBeenCalledTimes(2);
  });
});

describe("updateRelationshipMilestoneAction", () => {
  beforeEach(() => {
    process.env.ALLOWED_USER_EMAIL = "candidate@example.com";
    mocks.currentUser.mockReset();
    mocks.currentUser.mockResolvedValue({
      primaryEmailAddress: { emailAddress: "candidate@example.com" },
    });
    mocks.revalidatePath.mockClear();
  });

  test("saves day-90 proof and schedules the next quarterly relationship check-in", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-29T15:00:00.000Z"));
    const values = vi.fn<(value: unknown) => Promise<void>>(async () => undefined);
    const where = vi.fn(async () => undefined);
    const set = vi.fn(() => ({ where }));
    const milestone = {
      dayOffset: 90,
      evidenceToRecord: "Record the manager feedback and next objective.",
      id: draftId,
      nextAction: "Review the first-quarter outcome with the manager.",
      owner: "You",
      planVersion: 1,
      relationshipTarget: "Avery",
      sourceTaskId: "c9e8b99c-2f0f-4cb8-84bc-e42740b11980",
      status: "open",
      successCriteria: "Feedback and the next objective are documented.",
      title: "Quarterly relationship review",
    };
    const db = {
      insert: vi.fn(() => ({ values })),
      select: vi.fn(() => ({
        from: vi.fn(() => ({
          where: vi.fn(() => ({
            limit: vi.fn(async () => [milestone]),
          })),
        })),
      })),
      update: vi.fn(() => ({ set })),
    };
    mocks.getDb.mockReturnValue(db as never);
    const formData = new FormData();
    formData.set("action", "complete");
    formData.set("evidence", "Avery confirmed the first-quarter outcome and next objective.");
    formData.set("leadId", leadId);
    formData.set("milestoneId", draftId);

    try {
      await expect(updateRelationshipMilestoneAction(initialDraftActionState, formData)).resolves.toEqual({
        message: "Relationship task completed, proof saved, and the next quarterly check-in scheduled.",
        status: "success",
      });
    } finally {
      vi.useRealTimers();
    }

    expect(set).toHaveBeenCalledWith(expect.objectContaining({
      completionEvidence: "Avery confirmed the first-quarter outcome and next objective.",
      status: "completed",
    }));
    expect(values.mock.calls[0]?.[0]).toEqual(expect.objectContaining({
      dayOffset: 180,
      dueDate: new Date("2026-12-28T00:00:00.000Z"),
      leadId,
      title: "Quarterly relationship review",
    }));
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/aftercare");
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/leads/${leadId}`);
  });
});
