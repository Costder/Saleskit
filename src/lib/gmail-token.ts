import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const algorithm = "aes-256-gcm";
const ivBytes = 12;
const authTagBytes = 16;

function encryptionKey(rawKey: string): Buffer {
  const key = Buffer.from(rawKey, "base64");

  if (key.length !== 32) {
    throw new Error("GMAIL_REFRESH_TOKEN_ENCRYPTION_KEY must be 32 bytes base64");
  }

  return key;
}

export function encryptGmailRefreshToken(token: string, rawKey: string): string {
  const plaintext = token.trim();

  if (!plaintext) {
    throw new Error("refresh token is required");
  }

  const key = encryptionKey(rawKey);
  const iv = randomBytes(ivBytes);
  const cipher = createCipheriv(algorithm, key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return Buffer.concat([iv, authTag, ciphertext]).toString("base64");
}

export function decryptGmailRefreshToken(encryptedToken: string, rawKey: string): string {
  const payload = Buffer.from(encryptedToken, "base64");

  if (payload.length <= ivBytes + authTagBytes) {
    throw new Error("encrypted refresh token payload is invalid");
  }

  const key = encryptionKey(rawKey);
  const iv = payload.subarray(0, ivBytes);
  const authTag = payload.subarray(ivBytes, ivBytes + authTagBytes);
  const ciphertext = payload.subarray(ivBytes + authTagBytes);
  const decipher = createDecipheriv(algorithm, key, iv);
  decipher.setAuthTag(authTag);

  return Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString("utf8");
}
