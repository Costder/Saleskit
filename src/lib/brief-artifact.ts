export type BriefArtifactInput = {
  bodyMd: string;
  sources: string[];
};

export type BriefArtifact = {
  bodyMd: string;
  sources: string[];
};

const requiredSections = [
  "company snapshot",
  "the person",
  "likely pain",
  "questions",
  "i built the thing you need",
  "comp and context flags",
] as const;

const onePageCharacterLimit = 4_500;
const staleAfterMs = 14 * 24 * 60 * 60 * 1000;

function hasSection(bodyMd: string, section: string): boolean {
  const pattern = new RegExp(`^##\\s+${section}\\s*$`, "im");
  return pattern.test(bodyMd);
}

function questionCount(bodyMd: string): number {
  const lines = bodyMd.split(/\r?\n/);
  const start = lines.findIndex((line) => /^##\s+questions\s*$/i.test(line));

  if (start === -1) {
    return 0;
  }

  const sectionLines = [];
  for (const line of lines.slice(start + 1)) {
    if (/^##\s+/.test(line)) {
      break;
    }

    sectionLines.push(line);
  }

  return sectionLines
    .filter((line) => /^-\s+\S/.test(line.trim())).length;
}

function citedSourceNumbers(bodyMd: string): Set<number> {
  const citations = new Set<number>();

  for (const match of bodyMd.matchAll(/\[(\d+)\]/g)) {
    citations.add(Number.parseInt(match[1] ?? "", 10));
  }

  return citations;
}

export function validateBriefArtifact(input: BriefArtifactInput): BriefArtifact {
  const bodyMd = input.bodyMd.trim();
  const sources = input.sources.map((source) => source.trim()).filter(Boolean);

  if (!bodyMd) {
    throw new Error("brief body is required");
  }

  if (bodyMd.length > onePageCharacterLimit) {
    throw new Error("brief must fit on one page");
  }

  if (sources.length === 0) {
    throw new Error("brief requires at least one source URL");
  }

  for (const section of requiredSections) {
    if (!hasSection(bodyMd, section)) {
      throw new Error(`brief is missing required section: ${section}`);
    }
  }

  if (questionCount(bodyMd) !== 3) {
    throw new Error("brief must include exactly 3 questions");
  }

  const citedSources = citedSourceNumbers(bodyMd);

  if (citedSources.size === 0) {
    throw new Error("brief must cite at least one source marker");
  }

  for (const sourceNumber of citedSources) {
    if (sourceNumber < 1 || sourceNumber > sources.length) {
      throw new Error("brief cites source marker without matching source");
    }
  }

  for (let sourceIndex = 1; sourceIndex <= sources.length; sourceIndex += 1) {
    if (!citedSources.has(sourceIndex)) {
      throw new Error("brief source URL is not cited");
    }
  }

  return { bodyMd, sources };
}

export function briefIsStale({
  generatedAt,
  now,
}: {
  generatedAt: Date;
  now: Date;
}): boolean {
  return now.getTime() - generatedAt.getTime() >= staleAfterMs;
}
