import { describe, expect, test } from "vitest";
import { isAllowedUserEmail, localAuthBypassEnabled } from "./auth";

describe("single-user allowlist", () => {
  test("allows only the configured email, case-insensitively", () => {
    expect(
      isAllowedUserEmail({
        email: "candidate@example.com",
        allowedEmail: "candidate@example.com",
      }),
    ).toBe(true);
  });

  test("rejects all other signups", () => {
    expect(
      isAllowedUserEmail({
        email: "other@example.com",
        allowedEmail: "candidate@example.com",
      }),
    ).toBe(false);
  });

  test("fails closed when no allowed email is configured", () => {
    expect(
      isAllowedUserEmail({
        email: "candidate@example.com",
        allowedEmail: undefined,
      }),
    ).toBe(false);
  });

  test("permits bypass only when the database is loopback and it is explicitly enabled", () => {
    expect(localAuthBypassEnabled({
      DATABASE_URL: "postgresql://jobpilot:test@127.0.0.1:5432/jobpilot",
      LOCAL_AUTH_BYPASS: "true",
    })).toBe(true);
    expect(localAuthBypassEnabled({
      DATABASE_URL: "postgresql://jobpilot:test@remote.example.com:5432/jobpilot",
      LOCAL_AUTH_BYPASS: "true",
    })).toBe(false);
    expect(localAuthBypassEnabled({
      DATABASE_URL: "postgresql://jobpilot:test@127.0.0.1:5432/jobpilot",
      LOCAL_AUTH_BYPASS: "false",
    })).toBe(false);
  });
});
