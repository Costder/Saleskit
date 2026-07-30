import { describe, expect, test } from "vitest";
import { decryptGmailRefreshToken, encryptGmailRefreshToken } from "./gmail-token";

const key = Buffer.alloc(32, 7).toString("base64");

describe("Gmail refresh token encryption", () => {
  test("round-trips a refresh token without storing plaintext", () => {
    const encrypted = encryptGmailRefreshToken("refresh-token-value", key);

    expect(encrypted).not.toContain("refresh-token-value");
    expect(decryptGmailRefreshToken(encrypted, key)).toBe("refresh-token-value");
  });

  test("requires a 32-byte base64 key", () => {
    expect(() => encryptGmailRefreshToken("token", "short")).toThrow(
      "GMAIL_REFRESH_TOKEN_ENCRYPTION_KEY must be 32 bytes base64",
    );
  });
});
