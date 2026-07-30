export type IcpActionState = {
  message: string | null;
  status: "error" | "idle" | "success" | "warning";
};

export const initialIcpActionState: IcpActionState = {
  message: null,
  status: "idle",
};
