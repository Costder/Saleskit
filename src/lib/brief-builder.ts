import { z } from "zod";
import { validateBriefArtifact } from "./brief-artifact";
import type { BriefResearchPacket } from "./brief-research";

const briefLlmResultSchema = z.union([
  z.object({
    body_md: z.string().min(1),
    sources: z.array(z.string().url()).min(1),
  }),
  z.object({
    needs_research: z.literal(true),
    risk_notes: z.string().min(1),
  }),
]);

export type BriefLlmResult = z.infer<typeof briefLlmResultSchema>;

export type BuiltBriefResult =
  | {
      status: "ready";
      bodyMd: string;
      sources: string[];
      generatedAt: Date;
    }
  | {
      status: "needs_research";
      riskNotes: string;
    };

export async function buildBriefFromResearchPacket({
  callBriefModel,
  packet,
}: {
  callBriefModel: (packet: BriefResearchPacket) => Promise<unknown>;
  packet: BriefResearchPacket;
}): Promise<BuiltBriefResult> {
  if (packet.sources.length === 0) {
    return {
      status: "needs_research",
      riskNotes: "No source snippets were available for this lead.",
    };
  }

  const result = briefLlmResultSchema.parse(await callBriefModel(packet));

  if ("needs_research" in result) {
    return {
      status: "needs_research",
      riskNotes: result.risk_notes,
    };
  }

  const artifact = validateBriefArtifact({
    bodyMd: result.body_md,
    sources: result.sources,
  });

  return {
    status: "ready",
    bodyMd: artifact.bodyMd,
    sources: artifact.sources,
    generatedAt: new Date(packet.generatedAt),
  };
}
