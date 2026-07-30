import { beforeEach, describe, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const returning = vi.fn(async () => [{ id: "lead-1" }]);
  const onConflictDoNothing = vi.fn(() => ({ returning }));
  const values = vi.fn(() => ({ onConflictDoNothing }));
  const insert = vi.fn(() => ({ values }));

  return {
    currentUser: vi.fn(),
    db: { insert },
    insert,
    onConflictDoNothing,
    returning,
    values,
  };
});

vi.mock("@clerk/nextjs/server", () => ({
  currentUser: mocks.currentUser,
}));

vi.mock("@/db/client", () => ({
  getDb: () => mocks.db,
}));

import { POST } from "./route";

describe("/api/leads/import-csv", () => {
  beforeEach(() => {
    process.env.ALLOWED_USER_EMAIL = "candidate@example.com";
    mocks.currentUser.mockReset();
    mocks.currentUser.mockResolvedValue({
      primaryEmailAddress: { emailAddress: "candidate@example.com" },
    });
    mocks.insert.mockClear();
    mocks.values.mockClear();
    mocks.onConflictDoNothing.mockClear();
    mocks.returning.mockReset();
    mocks.returning.mockResolvedValue([{ id: "lead-1" }]);
  });

  test("imports CSV leads for the allowed user", async () => {
    const response = await POST(
      new Request("https://jobpilot.vercel.app/api/leads/import-csv", {
        method: "POST",
        body: [
          "company,title,url,source_ref",
          "OpenAI,Forward Deployed Engineer,https://jobs.openai.com/123,job-123",
        ].join("\n"),
      }) as never,
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      ok: true,
      parsed: 1,
      inserted: 1,
      duplicates: 0,
    });
    expect(mocks.values).toHaveBeenCalledWith([
      expect.objectContaining({
        company: "OpenAI",
        roleTitle: "Forward Deployed Engineer",
        source: "csv",
        sourceRef: "job-123",
      }),
    ]);
  });

  test("reports duplicates when source/source_ref already exists", async () => {
    mocks.returning.mockResolvedValueOnce([]);

    const response = await POST(
      new Request("https://jobpilot.vercel.app/api/leads/import-csv", {
        method: "POST",
        body: [
          "company,title,url,source_ref",
          "OpenAI,Forward Deployed Engineer,https://jobs.openai.com/123,job-123",
        ].join("\n"),
      }) as never,
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      ok: true,
      parsed: 1,
      inserted: 0,
      duplicates: 1,
    });
  });

  test("rejects missing or disallowed users", async () => {
    mocks.currentUser.mockResolvedValueOnce(null);

    const unauthenticated = await POST(
      new Request("https://jobpilot.vercel.app/api/leads/import-csv", {
        method: "POST",
        body: "",
      }) as never,
    );

    expect(unauthenticated.status).toBe(401);

    mocks.currentUser.mockResolvedValueOnce({
      primaryEmailAddress: { emailAddress: "someone@example.com" },
    });

    const forbidden = await POST(
      new Request("https://jobpilot.vercel.app/api/leads/import-csv", {
        method: "POST",
        body: "",
      }) as never,
    );

    expect(forbidden.status).toBe(403);
    expect(mocks.values).not.toHaveBeenCalled();
  });
});
