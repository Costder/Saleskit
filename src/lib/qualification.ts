import type { Qualification } from "./types";

export function qualificationCount(qualification: Qualification): number {
  return Object.values(qualification).filter((signal) => signal.value).length;
}

export function shouldQualifyLead({
  score,
  qualification,
}: {
  score: number | null;
  qualification: Qualification;
}): boolean {
  return score !== null && score >= 7 && qualificationCount(qualification) >= 3;
}
