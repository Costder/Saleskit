import { describe, expect, test } from "vitest";
import { parseJobAlertEmail } from "./gmail-parser";

describe("Gmail job alert parser", () => {
  test("parses a LinkedIn alert deterministically without storing unrelated body", () => {
    const parsed = parseJobAlertEmail({
      from: "jobs-noreply@linkedin.com",
      subject: "New Software Engineer jobs at OpenAI and more",
      body: [
        "OpenAI is hiring a Forward Deployed Engineer",
        "Location: Remote",
        "Apply: https://www.linkedin.com/jobs/view/123",
      ].join("\n"),
      messageId: "linkedin-123",
    });

    expect(parsed).toEqual({
      sourceRef: "linkedin-123",
      company: "OpenAI",
      roleTitle: "Forward Deployed Engineer",
      location: "Remote",
      url: "https://www.linkedin.com/jobs/view/123",
    });
  });

  test("parses an Indeed alert with title, company, and apply URL", () => {
    const parsed = parseJobAlertEmail({
      from: "alert@indeed.com",
      subject: "AI Sales Engineer jobs",
      body: [
        "AI Sales Engineer",
        "Mercor",
        "Phoenix, AZ",
        "https://www.indeed.com/viewjob?jk=abc",
      ].join("\n"),
      messageId: "indeed-abc",
    });

    expect(parsed.company).toBe("Mercor");
    expect(parsed.roleTitle).toBe("AI Sales Engineer");
    expect(parsed.location).toBe("Phoenix, AZ");
    expect(parsed.url).toBe("https://www.indeed.com/viewjob?jk=abc");
  });

  test("rejects unsupported senders so unrelated email is not processed", () => {
    expect(() =>
      parseJobAlertEmail({
        from: "friend@example.com",
        subject: "lunch",
        body: "Want to meet?",
        messageId: "personal-1",
      }),
    ).toThrow("Unsupported job alert sender");
  });
});
