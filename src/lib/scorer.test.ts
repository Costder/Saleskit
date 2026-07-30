import { describe, expect, test } from "vitest";
import { parseScorerOutput } from "./scorer";

const validOutput = {
  score: 8,
  rationale: "Agents +3, MCP +2, TypeScript +1, FDE wording +1, seed stage +1.",
  qualification: {
    pain: { value: true, note: "Agent evaluation pain is explicit." },
    buyer: { value: true, note: "Founder-led company." },
    fit: { value: true, note: "TypeScript and Postgres overlap." },
    timing: { value: true, note: "Active hiring signal." },
  },
  role_track: "fde",
  extracted: {
    company: "Acme AI",
    domain: "acme.example",
    contact_name: "Avery",
    contact_email: "avery@acme.example",
    comp_note: "Base range was not listed.",
  },
};

describe("scorer output", () => {
  test("accepts the prompt's complete typed output", () => {
    expect(parseScorerOutput(validOutput)).toEqual(validOutput);
  });

  test("rejects scores outside the rubric range and incomplete signals", () => {
    expect(() =>
      parseScorerOutput({
        ...validOutput,
        score: 11,
        qualification: {
          ...validOutput.qualification,
          fit: { value: true },
        },
      }),
    ).toThrow();
  });

  test("rejects a rationale that omits score math", () => {
    expect(() =>
      parseScorerOutput({
        ...validOutput,
        rationale: "This seems like a strong fit for the candidate.",
      }),
    ).toThrow("score adjustment");
  });
});
