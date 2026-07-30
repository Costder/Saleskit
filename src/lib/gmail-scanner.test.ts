import { describe, expect, test } from "vitest";
import {
  buildGmailPollingQueries,
  detectReplyTarget,
  extractEmailAddress,
  normalizeReplySubject,
} from "./gmail-scanner";

describe("Gmail scanner helpers", () => {
  test("builds readonly polling queries from configured alert filters", () => {
    expect(
      buildGmailPollingQueries({
        alertQuery: "from:(linkedin.com OR indeed.com OR wellfound.com)",
        replyWindowDays: 2,
      }),
    ).toEqual({
      alerts: "from:(linkedin.com OR indeed.com OR wellfound.com)",
      replies: "in:inbox newer_than:2d",
    });
  });

  test("extracts email addresses from Gmail From headers", () => {
    expect(extractEmailAddress("Ada Lovelace <ada@example.com>")).toBe(
      "ada@example.com",
    );
    expect(extractEmailAddress("FOO@EXAMPLE.COM")).toBe("foo@example.com");
  });

  test("normalizes reply subjects without treating the body as signal", () => {
    expect(normalizeReplySubject("Re: Fwd: Quick the candidate intro")).toBe(
      "quick the candidate intro",
    );
  });

  test("detects a reply by known lead contact email", () => {
    const target = detectReplyTarget(
      {
        id: "msg-1",
        from: "Hiring Manager <hm@example.com>",
        subject: "Re: AI tooling",
      },
      [
        {
          leadId: "lead-1",
          contactEmail: "hm@example.com",
          subject: "AI tooling",
        },
      ],
    );

    expect(target).toEqual({
      leadId: "lead-1",
      reason: "contact_email",
    });
  });

  test("detects a reply by known Gmail thread id before subject fallback", () => {
    const target = detectReplyTarget(
      {
        id: "msg-1",
        from: "unknown@example.com",
        subject: "Different subject",
        threadId: "thread-123",
      },
      [
        {
          leadId: "lead-1",
          contactEmail: "hm@example.com",
          subject: "AI tooling",
          threadId: "thread-123",
        },
      ],
    );

    expect(target).toEqual({
      leadId: "lead-1",
      reason: "thread_id",
    });
  });

  test("does not match unrelated inbox mail", () => {
    expect(
      detectReplyTarget(
        {
          id: "personal",
          from: "friend@example.com",
          subject: "Lunch",
        },
        [
          {
            leadId: "lead-1",
            contactEmail: "hm@example.com",
            subject: "AI tooling",
          },
        ],
      ),
    ).toBeNull();
  });
});
