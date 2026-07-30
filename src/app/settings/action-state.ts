export type SettingsActionState = {
  message: string | null;
  status: "error" | "idle" | "success";
};

export const initialSettingsActionState = {
  message: null,
  status: "idle",
} satisfies SettingsActionState;
