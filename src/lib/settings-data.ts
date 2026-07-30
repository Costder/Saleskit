import { getDb } from "@/db/client";
import {
  type GmailLabelFilters,
  type LlmProviderSetting,
  type SettingsModelChoices,
  type SettingsSequenceDayOffsets,
  settings,
} from "@/db/schema";

export type AppSettings = {
  dailySendCap: number;
  gmailLabelFilters: GmailLabelFilters;
  modelChoices: SettingsModelChoices;
  llmProvider: LlmProviderSetting;
  sequenceDayOffsets: SettingsSequenceDayOffsets;
  weeklyQuotaTarget: number;
};

export const defaultAppSettings: AppSettings = {
  dailySendCap: 8,
  gmailLabelFilters: {
    alertSenders: ["linkedin.com", "indeed.com", "wellfound.com"],
    replySearchQueries: ["in:inbox newer_than:2d"],
  },
  modelChoices: {
    director: "openrouter/auto:director",
    manager: "openrouter/auto:manager",
    workers: ["openrouter/auto:worker"],
  },
  llmProvider: "openrouter",
  sequenceDayOffsets: { step1: 0, step2: 3, step3: 8, step4: 18 },
  weeklyQuotaTarget: 20,
};

export type AppSettingsSnapshot = {
  settings: AppSettings;
  unavailableReason?: string;
};

export async function getAppSettings(): Promise<AppSettingsSnapshot> {
  if (!process.env.DATABASE_URL) {
    return {
      settings: defaultAppSettings,
      unavailableReason: "Database is not configured.",
    };
  }

  try {
    const [row] = await getDb()
      .select({
        dailySendCap: settings.dailySendCap,
        gmailLabelFilters: settings.gmailLabelFilters,
        modelChoices: settings.modelChoices,
        llmProvider: settings.llmProvider,
        sequenceDayOffsets: settings.sequenceDayOffsets,
        weeklyQuotaTarget: settings.weeklyQuotaTarget,
      })
      .from(settings)
      .limit(1);

    return { settings: row ?? defaultAppSettings };
  } catch (error) {
    return {
      settings: defaultAppSettings,
      unavailableReason:
        error instanceof Error ? error.message : "Settings data is unavailable.",
    };
  }
}
