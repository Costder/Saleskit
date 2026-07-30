import { describe, expect, test } from "vitest";
import {
  evaluateAftercarePlan,
  isRecurringRelationshipMilestone,
  nextRecurringRelationshipDueDate,
  parseAftercarePlan,
  relationshipAttention,
  relationshipDueDate,
} from "./aftercare";

const validPlan = {
  relationship_goal: "Become a trusted, reliable builder who delivers meaningful early value.",
  milestones: [
    { day_offset: 0, title: "Confirm expectations", next_action: "Review the first-week expectations with the hiring manager.", success_criteria: "The first-week priorities are written down and understood.", evidence_to_record: "The written priorities or a short meeting summary." },
    { day_offset: 7, title: "Share first progress", next_action: "Prepare a concise first-week progress update for the manager.", success_criteria: "The manager has confirmed the work is moving in the right direction.", evidence_to_record: "The update and any feedback or decisions received." },
    { day_offset: 30, title: "Review first value", next_action: "Prepare a 30-day review of delivered work, risks, and next priorities.", success_criteria: "A concrete result and the next priority are agreed with the manager.", evidence_to_record: "The review notes, result, and agreed next priority." },
    { day_offset: 60, title: "Strengthen the relationship", next_action: "Prepare a check-in on collaboration, blockers, and where more ownership helps.", success_criteria: "The manager has named a useful next area of ownership.", evidence_to_record: "The check-in summary and assigned ownership area." },
    { day_offset: 90, title: "Document impact", next_action: "Prepare a 90-day impact review and future improvement plan.", success_criteria: "The manager recognizes the delivered impact and next growth goals.", evidence_to_record: "The impact summary and agreed growth goals." },
  ],
  risks: ["Unclear priorities can create avoidable rework."],
};

describe("aftercare plan", () => {
  test("accepts a complete 0 to 90 day relationship plan", () => {
    const plan = parseAftercarePlan(validPlan);

    expect(evaluateAftercarePlan(plan)).toMatchObject({ passed: true, score: 100 });
    expect(relationshipDueDate({ acceptedAt: new Date("2026-07-12T18:00:00Z"), dayOffset: 30 })).toBe("2026-08-11");
  });

  test("rejects a plan with a missing lifecycle checkpoint", () => {
    expect(() => parseAftercarePlan({ ...validPlan, milestones: validPlan.milestones.slice(0, 4) })).toThrow();
  });

  test("derives relationship attention from durable status and due date", () => {
    expect(relationshipAttention({ status: "open", dueDate: "2026-07-11", today: "2026-07-12" })).toBe("overdue");
    expect(relationshipAttention({ status: "open", dueDate: "2026-07-12", today: "2026-07-12" })).toBe("due_today");
    expect(relationshipAttention({ status: "blocked", dueDate: "2026-07-12", today: "2026-07-12" })).toBe("blocked");
    expect(relationshipAttention({ status: "completed", dueDate: "2026-07-12", today: "2026-07-12" })).toBe("completed");
  });

  test("continues a completed quarterly review with the next local check-in", () => {
    expect(isRecurringRelationshipMilestone(90)).toBe(true);
    expect(isRecurringRelationshipMilestone(180)).toBe(true);
    expect(isRecurringRelationshipMilestone(60)).toBe(false);
    expect(nextRecurringRelationshipDueDate(new Date("2026-09-29T15:00:00.000Z"))).toBe("2026-12-28");
  });
});
