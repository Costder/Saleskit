import { beforeEach, describe, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  currentUser: vi.fn(),
  insert: vi.fn(),
  revalidatePath: vi.fn(),
  select: vi.fn(),
  values: vi.fn(),
}));

vi.mock("@clerk/nextjs/server", () => ({ currentUser: mocks.currentUser }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/db/client", () => ({
  getDb: () => ({ insert: mocks.insert, select: mocks.select }),
}));

import { saveSettingsAction } from "./actions";
import { initialSettingsActionState } from "./action-state";

function settingsFormData() {
  const formData = new FormData();
  formData.set("dailySendCap", "8");
  formData.set("directorModel", "openrouter/auto:director");
  formData.set("gmailAlertSenders", "linkedin.com\nindeed.com");
  formData.set("gmailReplyQueries", "in:inbox newer_than:2d");
  formData.set("managerModel", "openrouter/auto:manager");
  formData.set("llmProvider", "openrouter");
  formData.set("sequenceStep1", "0");
  formData.set("sequenceStep2", "3");
  formData.set("sequenceStep3", "8");
  formData.set("sequenceStep4", "18");
  formData.set("weeklyQuotaTarget", "20");
  formData.set("workerModels", "openrouter/auto:worker");
  return formData;
}

describe("saveSettingsAction", () => {
  beforeEach(() => {
    process.env.ALLOWED_USER_EMAIL = "candidate@example.com";
    mocks.currentUser.mockReset();
    mocks.currentUser.mockResolvedValue({
      primaryEmailAddress: { emailAddress: "candidate@example.com" },
    });
    mocks.select.mockReset();
    mocks.select.mockReturnValue({ from: () => ({ limit: async () => [] }) });
    mocks.insert.mockReset();
    mocks.values.mockReset();
    mocks.values.mockResolvedValue(undefined);
    mocks.insert.mockReturnValue({ values: mocks.values });
    mocks.revalidatePath.mockClear();
  });

  test("requires a signed-in allowlisted user", async () => {
    mocks.currentUser.mockResolvedValueOnce(null);

    await expect(
      saveSettingsAction(initialSettingsActionState, settingsFormData()),
    ).resolves.toEqual({
      message: "Sign in is required to update settings.",
      status: "error",
    });
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  test("creates the singleton settings row from validated form values", async () => {
    await expect(
      saveSettingsAction(initialSettingsActionState, settingsFormData()),
    ).resolves.toEqual({ message: "Settings saved.", status: "success" });

    expect(mocks.insert).toHaveBeenCalledTimes(1);
    expect(mocks.values).toHaveBeenCalledWith(
      expect.objectContaining({
        dailySendCap: 8,
        llmProvider: "openrouter",
        sequenceDayOffsets: { step1: 0, step2: 3, step3: 8, step4: 18 },
        weeklyQuotaTarget: 20,
      }),
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/settings");
  });
});
