export type AgentCommandState = {
  message: string | null;
  status: "error" | "idle" | "success";
};

export const initialAgentCommandState = {
  message: null,
  status: "idle",
} satisfies AgentCommandState;
