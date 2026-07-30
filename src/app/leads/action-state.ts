export type DraftActionState = {
  message: string | null;
  status: "error" | "idle" | "success" | "warning";
};

export const initialDraftActionState = {
  message: null,
  status: "idle",
} satisfies DraftActionState;
