import { describe, expect, test } from "vitest";
import { databasePoolConfig } from "./client";

describe("database pool configuration", () => {
  test("keeps local PostgreSQL connections small for the laptop runtime", () => {
    expect(databasePoolConfig("postgresql://jobpilot:test@127.0.0.1:5432/jobpilot")).toMatchObject({
      max: 1,
      idleTimeoutMillis: 20_000,
      connectionTimeoutMillis: 5_000,
      allowExitOnIdle: true,
    });
  });

  test("keeps cloud PostgreSQL capacity separate from the local runtime", () => {
    expect(databasePoolConfig("postgresql://user:test@ep-example.us-east-2.aws.neon.tech/neondb?sslmode=require")).toMatchObject({
      max: 10,
    });
  });
});
