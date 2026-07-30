import { describe, expect, test } from "vitest";
import {
  evaluateInboundTriage,
  formatInboundTriage,
  parseInboundTriage,
} from "./inbound";

const sources = [{ url: "https://acme.example" }];

function validTriage(overrides: Record<string, unknown> = {}) {
  return parseInboundTriage({
    kind: "offer",
    urgency: "reply_today",
    summary: { text: "Acme sent an employment offer.", evidence: ["message"] },
    facts: [
      { text: "The message identifies an offer for an FDE role.", evidence: ["message"] },
      { text: "Acme builds evaluation tooling.", evidence: ["S1"] },
    ],
    reply_draft: { subject: "Re: Forward deployed engineer offer", body: "Thank you for the offer. I am excited about the role and would like to review the scope, compensation, and timeline before confirming a decision." },
    call_questions: [
      "What does success look like in the first 30 days?",
      "Who will own the decision if terms need clarification?",
      "Which customer outcomes are most urgent for this role?",
    ],
    close_plan: ["Acknowledge receipt today.", "Confirm the decision path and open questions."],
    offer_checklist: ["Base compensation", "Equity and vesting", "Decision deadline"],
    risks: ["The message does not state the employment terms in full."],
    ...overrides,
  });
}

describe("inbound opportunity quality", () => {
  test("accepts and scores a cited inbound offer packet", () => {
    const triage = validTriage();
    const report = evaluateInboundTriage({
      messageBody: "We are pleased to offer you a Forward Deployed Engineer position.",
      sources,
      triage,
    });

    expect(report).toMatchObject({ passed: true, score: 100 });
    expect(formatInboundTriage({ sources, triage })).toContain("## Offer checks");
  });

  test("flags evidence references that do not exist", () => {
    const triage = validTriage({
      summary: { text: "Acme sent an employment offer.", evidence: ["S9"] },
    });
    const report = evaluateInboundTriage({ messageBody: "Offer", sources, triage });

    expect(report.passed).toBe(false);
    expect(report.checks.find((check) => check.id === "citation_integrity")?.passed).toBe(false);
  });
});
