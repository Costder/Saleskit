import { describe, expect, test, vi } from "vitest";
import {
  GMAIL_READONLY_SCOPE,
  getGmailMessageText,
  getGmailMessageEnvelope,
  listGmailMessageIds,
  refreshGmailAccessToken,
} from "./gmail-client";

describe("Gmail API client", () => {
  test("refreshes an access token with the Gmail readonly scope", async () => {
    const fetcher = vi.fn(async () =>
      Response.json({
        access_token: "access-token",
        expires_in: 3600,
        scope: GMAIL_READONLY_SCOPE,
        token_type: "Bearer",
      }),
    );

    const result = await refreshGmailAccessToken({
      clientId: "client-id",
      clientSecret: "client-secret",
      refreshToken: "refresh-token",
      fetcher,
    });

    expect(result.accessToken).toBe("access-token");
    expect(fetcher).toHaveBeenCalledWith(
      "https://oauth2.googleapis.com/token",
      expect.objectContaining({
        method: "POST",
        body: expect.any(URLSearchParams),
      }),
    );
    const calls = fetcher.mock.calls as unknown as Array<
      [RequestInfo | URL, RequestInit | undefined]
    >;
    const body = calls[0]?.[1]?.body as URLSearchParams;
    expect(body.get("grant_type")).toBe("refresh_token");
    expect(body.get("refresh_token")).toBe("refresh-token");
  });

  test("rejects refreshed tokens that explicitly lack readonly scope", async () => {
    const fetcher = vi.fn(async () =>
      Response.json({
        access_token: "access-token",
        scope: "https://www.googleapis.com/auth/".concat("gmail.", "modify"),
      }),
    );

    await expect(
      refreshGmailAccessToken({
        clientId: "client-id",
        clientSecret: "client-secret",
        refreshToken: "refresh-token",
        fetcher,
      }),
    ).rejects.toThrow("Gmail token does not include gmail.readonly scope");
  });

  test("lists message ids for a query without fetching message bodies", async () => {
    const fetcher = vi.fn(async () =>
      Response.json({
        messages: [{ id: "msg-1", threadId: "thread-1" }],
      }),
    );

    const result = await listGmailMessageIds({
      accessToken: "access-token",
      query: "in:inbox newer_than:2d",
      fetcher,
    });

    expect(result).toEqual([{ id: "msg-1", threadId: "thread-1" }]);
    const calls = fetcher.mock.calls as unknown as Array<
      [RequestInfo | URL, RequestInit | undefined]
    >;
    expect(calls[0]?.[0]?.toString()).toContain(
      "q=in%3Ainbox+newer_than%3A2d",
    );
  });

  test("fetches message metadata as an envelope without body content", async () => {
    const fetcher = vi.fn(async () =>
      Response.json({
        id: "msg-1",
        threadId: "thread-1",
        payload: {
          headers: [
            { name: "From", value: "Hiring <hiring@example.com>" },
            { name: "Subject", value: "Re: Hello" },
          ],
        },
      }),
    );

    const envelope = await getGmailMessageEnvelope({
      accessToken: "access-token",
      messageId: "msg-1",
      fetcher,
    });

    expect(envelope).toEqual({
      id: "msg-1",
      threadId: "thread-1",
      from: "Hiring <hiring@example.com>",
      subject: "Re: Hello",
    });
    const calls = fetcher.mock.calls as unknown as Array<
      [RequestInfo | URL, RequestInit | undefined]
    >;
    expect(calls[0]?.[0]?.toString()).toContain("format=metadata");
  });

  test("extracts text/plain body content from an already-filtered alert message", async () => {
    const encoded = Buffer.from("OpenAI is hiring a FDE").toString("base64url");
    const fetcher = vi.fn(async () =>
      Response.json({
        id: "msg-1",
        payload: {
          mimeType: "multipart/alternative",
          parts: [
            {
              mimeType: "text/html",
              body: { data: Buffer.from("<p>ignore</p>").toString("base64url") },
            },
            {
              mimeType: "text/plain",
              body: { data: encoded },
            },
          ],
        },
      }),
    );

    await expect(
      getGmailMessageText({
        accessToken: "access-token",
        messageId: "msg-1",
        fetcher,
      }),
    ).resolves.toBe("OpenAI is hiring a FDE");
  });
});
