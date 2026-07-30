import { describe, expect, test } from "vitest";
import { routeTasks } from "./task-router";
import type { RouterLead, RouterTask } from "./task-router";

const today = "2026-07-09";

const baseLead: RouterLead = {
  id: "8fcd6268-8fd6-4e7b-8772-1b9a102c3b46",
  stage: "prospect",
  score: null,
  nextTouchDate: null,
  reviveAt: null,
  sequenceStep: 0,
  hasBrief: false,
  hasAiWatchoutNote: false,
  hasCompanyResearch: true,
};

const existingTasks: RouterTask[] = [];

describe("task router", () => {
  test("queues score tasks for new unscored prospect leads", () => {
    const routed = routeTasks({
      today,
      leads: [baseLead],
      existingTasks,
      monthlyBudgetExceeded: false,
    });

    expect(routed).toEqual([
      expect.objectContaining({
        type: "score",
        leadId: baseLead.id,
        assignedTier: "worker",
        priority: 70,
        mandate: expect.objectContaining({
          objective: "Score lead fit for the candidate's job-search pipeline",
          outputSchemaId: "scorer.v1",
        rubricId: "score.rubric.v1",
        }),
      }),
    ]);
  });

  test("queues company research before an unscored prospect can be scored", () => {
    const routed = routeTasks({
      today,
      leads: [{ ...baseLead, hasCompanyResearch: false }],
      existingTasks,
      monthlyBudgetExceeded: false,
    });

    expect(routed).toEqual([
      expect.objectContaining({
        type: "research",
        mandate: expect.objectContaining({ outputSchemaId: "opportunity-research.v1" }),
      }),
    ]);
  });

  test("queues aftercare for a closed-won lead without a success plan", () => {
    const routed = routeTasks({
      today,
      leads: [{ ...baseLead, stage: "closed_won", score: 9, hasRelationshipPlan: false }],
      existingTasks,
      monthlyBudgetExceeded: false,
    });

    expect(routed).toEqual([expect.objectContaining({ type: "aftercare" })]);
  });

  test("does not create a second relationship plan for a won lead", () => {
    const routed = routeTasks({
      today,
      leads: [{ ...baseLead, stage: "closed_won", score: 9, hasRelationshipPlan: true }],
      existingTasks,
      monthlyBudgetExceeded: false,
    });

    expect(routed).toEqual([]);
  });

  test("queues due draft tasks for in-sequence leads", () => {
    const routed = routeTasks({
      today,
      leads: [
        {
          ...baseLead,
          stage: "in_sequence",
          score: 8,
          nextTouchDate: "2026-07-09",
          sequenceStep: 2,
        },
      ],
      existingTasks,
      monthlyBudgetExceeded: false,
    });

    expect(routed[0]).toMatchObject({
      type: "draft",
      assignedTier: "worker",
      priority: 90,
      mandate: {
        objective: "Draft sequence step 3 for human review",
        inputRefs: [baseLead.id],
        outputSchemaId: "drafter.v1",
        rubricId: "draft.rubric.v1",
        tokenBudget: 1200,
      },
    });
  });

  test("queues the first reviewable draft for qualified leads", () => {
    const routed = routeTasks({
      today,
      leads: [
        {
          ...baseLead,
          stage: "qualified",
          score: 8,
          sequenceStep: 0,
        },
      ],
      existingTasks,
      monthlyBudgetExceeded: false,
    });

    expect(routed).toEqual([
      expect.objectContaining({
        type: "draft",
        mandate: expect.objectContaining({
          objective: "Draft sequence step 1 for human review",
        }),
      }),
    ]);
  });

  test("does not queue a fifth draft after the breakup step", () => {
    const routed = routeTasks({
      today,
      leads: [
        {
          ...baseLead,
          stage: "in_sequence",
          score: 8,
          nextTouchDate: "2026-07-09",
          sequenceStep: 4,
        },
      ],
      existingTasks,
      monthlyBudgetExceeded: false,
    });

    expect(routed).toEqual([]);
  });

  test("queues brief tasks for replied or meeting-booked leads without briefs", () => {
    const routed = routeTasks({
      today,
      leads: [
        { ...baseLead, stage: "replied", score: 8, hasBrief: false },
        {
          ...baseLead,
          id: "2fded584-2da4-4cf5-8a06-8cc12f7cd63d",
          stage: "meeting_booked",
          score: 9,
          hasBrief: true,
          hasAiWatchoutNote: true,
        },
      ],
      existingTasks,
      monthlyBudgetExceeded: false,
    });

    expect(routed).toHaveLength(1);
    expect(routed[0]).toMatchObject({
      type: "brief",
      leadId: baseLead.id,
      assignedTier: "worker",
      priority: 80,
    });
  });

  test("queues watchout note tasks after a brief exists and no ai watchout note exists", () => {
    const routed = routeTasks({
      today,
      leads: [
        {
          ...baseLead,
          stage: "replied",
          score: 8,
          hasBrief: true,
          hasAiWatchoutNote: false,
        },
      ],
      existingTasks,
      monthlyBudgetExceeded: false,
    });

    expect(routed).toEqual([
      expect.objectContaining({
        type: "watchout_note",
        leadId: baseLead.id,
        assignedTier: "worker",
        priority: 60,
        mandate: expect.objectContaining({
          objective: "Write one ai_watchout note from the current brief",
          outputSchemaId: "watchout-note.v1",
          rubricId: "watchout-note.rubric.v1",
          tokenBudget: 500,
        }),
      }),
    ]);
  });

  test("does not enqueue duplicate active tasks for the same type and lead", () => {
    const routed = routeTasks({
      today,
      leads: [baseLead],
      existingTasks: [
        {
          leadId: baseLead.id,
          type: "score",
          status: "queued",
        },
      ],
      monthlyBudgetExceeded: false,
    });

    expect(routed).toEqual([]);
  });

  test("enforces max 3 concurrent tasks per lead and max 25 tasks per run", () => {
    const leads = Array.from({ length: 30 }, (): RouterLead => ({
      ...baseLead,
      id: crypto.randomUUID(),
      stage: "prospect",
      score: null,
    }));

    const routed = routeTasks({
      today,
      leads,
      existingTasks,
      monthlyBudgetExceeded: false,
    });

    expect(routed).toHaveLength(25);

    const capped = routeTasks({
      today,
      leads: [baseLead],
      existingTasks: [
        { leadId: baseLead.id, type: "score", status: "queued" },
        { leadId: baseLead.id, type: "draft", status: "assigned" },
        { leadId: baseLead.id, type: "brief", status: "in_review" },
      ],
      monthlyBudgetExceeded: false,
    });

    expect(capped).toEqual([]);
  });

  test("when budget is exceeded, pauses briefs and notes before scoring and drafts", () => {
    const routed = routeTasks({
      today,
      leads: [
        { ...baseLead, stage: "replied", score: 8, hasBrief: false },
        {
          ...baseLead,
          id: "7c847820-3928-4b7f-b2df-ccafc9e3292b",
          stage: "replied",
          score: 8,
          hasBrief: true,
          hasAiWatchoutNote: false,
        },
        {
          ...baseLead,
          id: "2fded584-2da4-4cf5-8a06-8cc12f7cd63d",
          stage: "prospect",
          score: null,
        },
      ],
      existingTasks,
      monthlyBudgetExceeded: true,
    });

    expect(routed.map((task) => task.type)).toEqual(["score"]);
  });

  test("filters allowed task types before enforcing the 25-task run cap", () => {
    const repliedLeads = Array.from({ length: 25 }, (): RouterLead => ({
      ...baseLead,
      id: crypto.randomUUID(),
      stage: "replied",
      score: 8,
      hasBrief: false,
    }));
    const unscoredLead: RouterLead = {
      ...baseLead,
      id: crypto.randomUUID(),
      stage: "prospect",
      score: null,
    };

    const routed = routeTasks({
      today,
      allowedTypes: ["score"],
      leads: [...repliedLeads, unscoredLead],
      existingTasks,
      monthlyBudgetExceeded: false,
    });

    expect(routed).toHaveLength(1);
    expect(routed[0]?.type).toBe("score");
  });
});
