import { describe, expect, test } from "vitest";
import { leadNaturalKey } from "./dedupe";

describe("lead natural keys", () => {
  test("uses source and source_ref as the dedupe key", () => {
    expect(
      leadNaturalKey({
        source: "hn",
        sourceRef: "42899123",
      }),
    ).toBe("hn:42899123");
  });

  test("trims and lowercases source references", () => {
    expect(
      leadNaturalKey({
        source: "email_alert",
        sourceRef: " Message-ID-ABC ",
      }),
    ).toBe("email_alert:message-id-abc");
  });

  test("rejects empty source references", () => {
    expect(() =>
      leadNaturalKey({
        source: "manual",
        sourceRef: " ",
      }),
    ).toThrow("sourceRef is required");
  });
});
