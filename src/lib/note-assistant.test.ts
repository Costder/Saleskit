import { describe, expect, test } from "vitest";
import {
  createAiWatchoutNote,
  normalizeWatchoutBullets,
  type ExistingLeadNote,
} from "./note-assistant";

const leadId = "8fcd6268-8fd6-4e7b-8772-1b9a102c3b46";

describe("note assistant", () => {
  test("normalizes watchout output into at most three markdown bullets", () => {
    expect(
      normalizeWatchoutBullets(
        [
          "- They emphasized eval tooling twice; lead with production test coverage.",
          "2. Ask where demos lose trust today.",
          "Bring up permissions before payments.",
          "- Extra bullet should be dropped.",
        ].join("\n"),
      ),
    ).toBe(
      [
        "- They emphasized eval tooling twice; lead with production test coverage.",
        "- Ask where demos lose trust today.",
        "- Bring up permissions before payments.",
      ].join("\n"),
    );
  });

  test("creates one ai_watchout note when none exists", () => {
    expect(
      createAiWatchoutNote({
        leadId,
        body: "- Lead with eval proof.",
        existingNotes: [],
      }),
    ).toEqual({
      leadId,
      author: "agent",
      kind: "ai_watchout",
      body: "- Lead with eval proof.",
    });
  });

  test("does not overwrite an existing ai_watchout note", () => {
    const existingNotes: ExistingLeadNote[] = [
      {
        author: "agent",
        kind: "ai_watchout",
        body: "- Existing note.",
      },
      {
        author: "user",
        kind: "general",
        body: "Manual user note.",
      },
    ];

    expect(
      createAiWatchoutNote({
        leadId,
        body: "- New note.",
        existingNotes,
      }),
    ).toBeNull();
  });

  test("rejects empty watchout output", () => {
    expect(() => normalizeWatchoutBullets("   \n")).toThrow(
      "watchout note requires at least one bullet",
    );
  });
});
