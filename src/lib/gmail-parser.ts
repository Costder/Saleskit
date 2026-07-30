import { z } from "zod";

const jobAlertInputSchema = z.object({
  from: z.string().min(1),
  subject: z.string(),
  body: z.string(),
  messageId: z.string().min(1),
});

export type JobAlertEmailInput = z.infer<typeof jobAlertInputSchema>;

export type ParsedJobAlert = {
  sourceRef: string;
  company: string;
  roleTitle: string;
  location: string;
  url: string;
};

const supportedSenders = ["linkedin.com", "indeed.com", "wellfound.com"];

function senderIsSupported(from: string): boolean {
  const normalized = from.toLowerCase();
  return supportedSenders.some((sender) => normalized.includes(sender));
}

function lines(body: string): string[] {
  return body
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function extractUrl(body: string): string {
  const [url] = body.match(/https?:\/\/[^\s<>"']+/i) ?? [];

  if (!url) {
    throw new Error("Job alert URL not found");
  }

  return url;
}

function parseLinkedInAlert(input: JobAlertEmailInput): ParsedJobAlert {
  const bodyLines = lines(input.body);
  const hiringLine = bodyLines.find((line) =>
    /\s+is hiring\s+/i.test(line),
  );

  if (!hiringLine) {
    throw new Error("LinkedIn job alert format not recognized");
  }

  const match = hiringLine.match(/^(.+?)\s+is hiring\s+(?:an?\s+)?(.+)$/i);

  if (!match) {
    throw new Error("LinkedIn job alert format not recognized");
  }

  const locationLine = bodyLines.find((line) => /^location:/i.test(line));

  return {
    sourceRef: input.messageId,
    company: match[1].trim(),
    roleTitle: match[2].trim(),
    location: locationLine?.replace(/^location:\s*/i, "").trim() ?? "Unknown",
    url: extractUrl(input.body),
  };
}

function parseLineStackAlert(input: JobAlertEmailInput): ParsedJobAlert {
  const bodyLines = lines(input.body);
  const url = extractUrl(input.body);
  const contentLines = bodyLines.filter((line) => !line.startsWith("http"));

  if (contentLines.length < 3) {
    throw new Error("Job alert format not recognized");
  }

  return {
    sourceRef: input.messageId,
    roleTitle: contentLines[0],
    company: contentLines[1],
    location: contentLines[2],
    url,
  };
}

export function parseJobAlertEmail(rawInput: JobAlertEmailInput): ParsedJobAlert {
  const input = jobAlertInputSchema.parse(rawInput);

  if (!senderIsSupported(input.from)) {
    throw new Error("Unsupported job alert sender");
  }

  if (input.from.toLowerCase().includes("linkedin.com")) {
    return parseLinkedInAlert(input);
  }

  return parseLineStackAlert(input);
}
