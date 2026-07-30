import { describe, expect, test } from "vitest";
import { buildRelationshipWorkspaceSnapshot } from "./aftercare-data";

const baseRow = {
  blockedReason: null,
  company: "Acme AI",
  completedAt: null,
  completionEvidence: null,
  contactName: "Avery",
  contactRole: "Head of AI",
  evidenceToRecord: "A short summary of the decision and next step.",
  id: "milestone-1",
  leadId: "lead-1",
  nextAction: "Prepare a concise first-week check-in for Avery.",
  owner: "You",
  relationshipTarget: "Avery",
  roleTitle: "Forward Deployed Engineer",
  status: "open" as const,
  successCriteria: "Avery has confirmed the first-week direction.",
  title: "Share first progress",
};

describe("relationship workspace", () => {
  test("puts blocked and overdue milestones ahead of upcoming work", () => {
    const snapshot = buildRelationshipWorkspaceSnapshot([
      { ...baseRow, id: "upcoming", dueDate: new Date("2026-07-30T00:00:00Z") },
      { ...baseRow, id: "overdue", dueDate: new Date("2026-07-11T00:00:00Z") },
      { ...baseRow, id: "blocked", dueDate: new Date("2026-07-12T00:00:00Z"), status: "blocked" as const },
    ], new Date("2026-07-12T18:00:00Z"));

    expect(snapshot.attention).toEqual({ blocked: 1, dueToday: 0, overdue: 1 });
    expect(snapshot.relationships[0]?.nextMilestone.id).toBe("blocked");
  });
});
