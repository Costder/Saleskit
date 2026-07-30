import { beforeEach, describe, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  currentUser: vi.fn(),
  insert: vi.fn(),
  revalidatePath: vi.fn(),
  select: vi.fn(),
  set: vi.fn(),
  update: vi.fn(),
  values: vi.fn(),
  where: vi.fn(),
}));

vi.mock("@clerk/nextjs/server", () => ({ currentUser: mocks.currentUser }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/db/client", () => ({
  getDb: () => ({
    insert: mocks.insert,
    select: mocks.select,
    update: mocks.update,
  }),
}));

import { recordDirectorRecommendationDecision } from "./actions";

const artifactId = "4eb2a3a0-43c0-4fce-9c70-30e99c3a5aaf";

function decisionFormData(decision = "approved"): FormData {
  const formData = new FormData();
  formData.set("artifactId", artifactId);
  formData.set("recommendationKey", "recommendation-0");
  formData.set("decision", decision);
  return formData;
}

describe("recordDirectorRecommendationDecision", () => {
  beforeEach(() => {
    process.env.ALLOWED_USER_EMAIL = "candidate@example.com";
    mocks.currentUser.mockReset();
    mocks.select.mockReset();
    mocks.update.mockReset();
    mocks.insert.mockReset();
    mocks.set.mockReset();
    mocks.where.mockReset();
    mocks.values.mockReset();
    mocks.revalidatePath.mockClear();
    mocks.currentUser.mockResolvedValue({
      primaryEmailAddress: { emailAddress: "candidate@example.com" },
    });
    mocks.select.mockReturnValue({
      from: () => ({
        where: () => ({
          limit: async () => [
            {
              id: artifactId,
              kind: "director_report",
              payload: {
                summary: "Replies improved.",
                working: ["Specific hooks"],
                leaking: ["Late follow-up"],
                recommendations: [
                  {
                    title: "Refresh step one",
                    rationale: "Higher replies",
                    action: "Update the rubric",
                    approvalRequired: true,
                  },
                ],
              },
              taskId: "task-1",
            },
          ],
        }),
      }),
    });
    mocks.update.mockReturnValue({ set: mocks.set });
    mocks.set.mockReturnValue({ where: mocks.where });
    mocks.insert.mockReturnValue({ values: mocks.values });
    mocks.where.mockResolvedValue(undefined);
    mocks.values.mockResolvedValue(undefined);
  });

  test("requires the allowlisted user", async () => {
    mocks.currentUser.mockResolvedValueOnce(null);

    await expect(recordDirectorRecommendationDecision(decisionFormData())).rejects.toThrow(
      "Sign in is required",
    );
    expect(mocks.update).not.toHaveBeenCalled();
  });

  test("persists an approval and writes a human audit review", async () => {
    await recordDirectorRecommendationDecision(decisionFormData());

    expect(mocks.set).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({
          decisions: { "recommendation-0": "approved" },
        }),
      }),
    );
    expect(mocks.values).toHaveBeenCalledWith(
      expect.objectContaining({
        reviewerTier: "human",
        taskId: "task-1",
        verdict: "pass",
      }),
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/stats");
  });
});
