import type { BriefResearchSource } from "./brief-research";
import type { OpportunityResearch } from "./opportunity-research";

export type ResearchQualityCheck = {
  id:
    | "source_packet"
    | "citation_integrity"
    | "summary_evidence"
    | "company_insights"
    | "interviewer_disclosure"
    | "call_questions"
    | "close_plan"
    | "risks";
  label: string;
  passed: boolean;
  points: number;
  reason: string;
};

export type ResearchQualityReport = {
  checks: ResearchQualityCheck[];
  passed: boolean;
  required_changes: string[];
  score: number;
};

function allCitations(research: OpportunityResearch): string[] {
  return [
    ...research.company_snapshot.source_ids,
    ...research.opportunity.source_ids,
    ...research.company_insights.flatMap((insight) => insight.source_ids),
    ...research.interviewer_insights.flatMap((insight) => insight.source_ids),
  ];
}

function check({
  id,
  label,
  passed,
  points,
  reason,
}: ResearchQualityCheck): ResearchQualityCheck {
  return { id, label, passed, points, reason };
}

export function evaluateOpportunityResearch({
  research,
  sources,
}: {
  research: OpportunityResearch;
  sources: readonly BriefResearchSource[];
}): ResearchQualityReport {
  const sourceIds = new Set(sources.map((_, index) => `S${index + 1}`));
  const citations = allCitations(research);
  const uniqueCitations = new Set(citations);
  const uncitedInterviewerInsights = research.interviewer_insights.filter(
    (insight) => insight.source_ids.length === 0,
  );
  const expectedDistinctCitations = Math.min(2, sources.length);
  const checks: ResearchQualityCheck[] = [
    check({
      id: "source_packet",
      label: "Source packet",
      passed: sources.length > 0,
      points: 10,
      reason: sources.length > 0 ? `${sources.length} source${sources.length === 1 ? "" : "s"} supplied.` : "No source evidence was supplied.",
    }),
    check({
      id: "citation_integrity",
      label: "Citation integrity",
      passed: citations.length > 0 && citations.every((citation) => sourceIds.has(citation)),
      points: 15,
      reason: citations.length === 0
        ? "No source citations were supplied."
        : citations.every((citation) => sourceIds.has(citation))
          ? "Every citation maps to a supplied source."
          : "One or more citations do not map to a supplied source.",
    }),
    check({
      id: "summary_evidence",
      label: "Company and opportunity evidence",
      passed: research.company_snapshot.source_ids.length > 0 && research.opportunity.source_ids.length > 0,
      points: 15,
      reason: "Both the company summary and opportunity must cite source evidence.",
    }),
    check({
      id: "company_insights",
      label: "Company insights",
      passed:
        research.company_insights.length >= 2 &&
        research.company_insights.every((insight) => insight.source_ids.length > 0) &&
        uniqueCitations.size >= expectedDistinctCitations,
      points: 15,
      reason:
        uniqueCitations.size >= expectedDistinctCitations
          ? "Company insights are cited and use the available source coverage."
          : "Company insights need cited evidence from the available sources.",
    }),
    check({
      id: "interviewer_disclosure",
      label: "Interviewer insight or disclosure",
      passed:
        research.interviewer_insights.length > 0 &&
        (research.interviewer_insights.some((insight) => insight.source_ids.length > 0) ||
          uncitedInterviewerInsights.every((insight) => /\b(no direct|unknown|not supplied|not available|not identified)\b/i.test(insight.insight))),
      points: 10,
      reason: "Use sourced interviewer evidence or clearly disclose that the source packet has none.",
    }),
    check({
      id: "call_questions",
      label: "Call questions",
      passed: research.call_questions.length >= 3,
      points: 15,
      reason: "At least three useful questions are required for the call.",
    }),
    check({
      id: "close_plan",
      label: "Close plan",
      passed: research.close_strategy.length >= 2 && research.first_move.trim().length > 0,
      points: 10,
      reason: "A close plan needs two moves and a concrete first move.",
    }),
    check({
      id: "risks",
      label: "Risk coverage",
      passed: research.risks.length >= 1,
      points: 10,
      reason: "At least one evidence gap or objection is required.",
    }),
  ];
  const score = checks.filter((item) => item.passed).reduce((total, item) => total + item.points, 0);
  const criticalIds = new Set<ResearchQualityCheck["id"]>([
    "source_packet",
    "citation_integrity",
    "summary_evidence",
    "company_insights",
    "call_questions",
  ]);
  const required_changes = checks.filter((item) => !item.passed).map((item) => item.reason);

  return {
    checks,
    passed: score >= 80 && checks.filter((item) => criticalIds.has(item.id)).every((item) => item.passed),
    required_changes,
    score,
  };
}

export function formatResearchQualityReport({
  report,
  verdict,
  fixInstructions,
}: {
  report: ResearchQualityReport;
  verdict: "pass" | "rework" | "reject" | "escalate";
  fixInstructions: string | null;
}): string {
  return [
    "## Research quality check",
    `Deterministic score: ${report.score}/100 (${report.passed ? "pass" : "needs work"})`,
    `QA verdict: ${verdict}`,
    "",
    "## Checklist",
    ...report.checks.map((item) => `- ${item.passed ? "Pass" : "Needs work"}: ${item.label} (${item.points} points) - ${item.reason}`),
    ...(fixInstructions ? ["", "## QA instructions", fixInstructions] : []),
  ].join("\n");
}
