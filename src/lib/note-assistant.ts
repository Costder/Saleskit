export type ExistingLeadNote = {
  author: "agent" | "user";
  kind: "aftercare" | "ai_watchout" | "company_research" | "general" | "inbound_packet" | "inbound_quality" | "inbound_response" | "post_call" | "pre_call" | "research_quality";
  body: string;
};

export type NewAiWatchoutNote = {
  leadId: string;
  author: "agent";
  kind: "ai_watchout";
  body: string;
};

function cleanBullet(line: string): string | null {
  const cleaned = line
    .trim()
    .replace(/^[-*]\s+/, "")
    .replace(/^\d+[.)]\s+/, "")
    .trim();

  return cleaned ? `- ${cleaned}` : null;
}

export function normalizeWatchoutBullets(output: string): string {
  const bullets = output
    .split(/\r?\n/)
    .map(cleanBullet)
    .filter((line): line is string => line !== null)
    .slice(0, 3);

  if (bullets.length === 0) {
    throw new Error("watchout note requires at least one bullet");
  }

  return bullets.join("\n");
}

export function createAiWatchoutNote({
  body,
  existingNotes,
  leadId,
}: {
  body: string;
  existingNotes: readonly ExistingLeadNote[];
  leadId: string;
}): NewAiWatchoutNote | null {
  const hasExistingWatchout = existingNotes.some(
    (note) => note.author === "agent" && note.kind === "ai_watchout",
  );

  if (hasExistingWatchout) {
    return null;
  }

  return {
    leadId,
    author: "agent",
    kind: "ai_watchout",
    body: normalizeWatchoutBullets(body),
  };
}
