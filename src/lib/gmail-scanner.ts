export type GmailPollingQueries = {
  alerts: string;
  replies: string;
};

export type GmailMessageEnvelope = {
  id: string;
  from: string;
  subject: string;
  threadId?: string | null;
};

export type KnownReplyTarget = {
  leadId: string;
  contactEmail?: string | null;
  subject?: string | null;
  threadId?: string | null;
};

export type ReplyDetection = {
  leadId: string;
  reason: "contact_email" | "thread_id" | "subject";
};

export function buildGmailPollingQueries({
  alertQuery,
  replyWindowDays = 2,
}: {
  alertQuery: string;
  replyWindowDays?: number;
}): GmailPollingQueries {
  const trimmedAlertQuery = alertQuery.trim();

  if (!trimmedAlertQuery) {
    throw new Error("alertQuery is required");
  }

  if (!Number.isInteger(replyWindowDays) || replyWindowDays < 1) {
    throw new Error("replyWindowDays must be a positive integer");
  }

  return {
    alerts: trimmedAlertQuery,
    replies: `in:inbox newer_than:${replyWindowDays}d`,
  };
}

export function extractEmailAddress(from: string): string {
  const bracketMatch = from.match(/<([^<>@\s]+@[^<>@\s]+)>/);
  const rawEmail =
    bracketMatch?.[1] ?? from.match(/[^<>\s]+@[^<>\s]+/)?.[0] ?? "";
  return rawEmail.trim().toLowerCase();
}

export function normalizeReplySubject(subject: string): string {
  return subject
    .replace(/^(\s*(re|fw|fwd):\s*)+/i, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function nonEmpty(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export function detectReplyTarget(
  message: GmailMessageEnvelope,
  targets: readonly KnownReplyTarget[],
): ReplyDetection | null {
  const fromEmail = extractEmailAddress(message.from);
  const messageThreadId = nonEmpty(message.threadId);
  const messageSubject = normalizeReplySubject(message.subject);

  for (const target of targets) {
    const contactEmail = nonEmpty(target.contactEmail)?.toLowerCase();

    if (contactEmail && contactEmail === fromEmail) {
      return { leadId: target.leadId, reason: "contact_email" };
    }
  }

  for (const target of targets) {
    const targetThreadId = nonEmpty(target.threadId);

    if (messageThreadId && targetThreadId && messageThreadId === targetThreadId) {
      return { leadId: target.leadId, reason: "thread_id" };
    }
  }

  for (const target of targets) {
    const targetSubject = nonEmpty(target.subject);

    if (
      targetSubject &&
      messageSubject &&
      normalizeReplySubject(targetSubject) === messageSubject
    ) {
      return { leadId: target.leadId, reason: "subject" };
    }
  }

  return null;
}
