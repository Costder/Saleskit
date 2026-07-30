import { beforeEach, describe, expect, test, vi } from "vitest";

const valuesMock = vi.fn(async () => undefined);
const insertMock = vi.fn(() => ({ values: valuesMock }));

vi.mock("@/db/client", () => ({
  getDb: () => ({
    insert: insertMock,
  }),
}));

import { GET } from "./route";

const leadId = "8fcd6268-8fd6-4e7b-8772-1b9a102c3b46";

describe("/r/[leadId]", () => {
  beforeEach(() => {
    insertMock.mockClear();
    valuesMock.mockReset();
    valuesMock.mockResolvedValue(undefined);
  });

  test("logs a resume click then redirects to canonical resume", async () => {
    const response = await GET(
      new Request(`https://jobpilot.vercel.app/r/${leadId}`, {
        headers: {
          referer: "https://example.com/thread",
          "user-agent": "Mozilla/5.0",
          "x-forwarded-for": "203.0.113.10",
          "x-vercel-ip-country": "US",
          "x-vercel-ip-country-region": "AZ",
        },
      }) as never,
      { params: Promise.resolve({ leadId }) },
    );

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/resume");
    expect(valuesMock).toHaveBeenCalledWith(
      expect.objectContaining({
        leadId,
        type: "resume_click",
        metadata: {
          userAgent: "Mozilla/5.0",
          referer: "https://example.com/thread",
          coarseGeo: {
            country: "US",
            region: "AZ",
          },
        },
      }),
    );
    const insertedEvent = valuesMock.mock.calls.at(0)?.at(0);
    expect(JSON.stringify(insertedEvent)).not.toContain("203.0.113.10");
  });

  test("redirects even when analytics logging fails", async () => {
    valuesMock.mockRejectedValueOnce(new Error("database unavailable"));

    const response = await GET(
      new Request(`https://jobpilot.vercel.app/r/${leadId}`) as never,
      { params: Promise.resolve({ leadId }) },
    );

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/resume");
  });

  test("rejects malformed lead IDs without writing an event", async () => {
    const response = await GET(
      new Request("https://jobpilot.vercel.app/r/not-a-uuid") as never,
      { params: Promise.resolve({ leadId: "not-a-uuid" }) },
    );

    expect(response.status).toBe(404);
    expect(valuesMock).not.toHaveBeenCalled();
  });
});
