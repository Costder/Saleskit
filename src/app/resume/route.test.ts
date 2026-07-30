import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { GET } from "./route";

describe("/resume", () => {
  let temporaryDirectory: string;

  beforeEach(async () => {
    temporaryDirectory = await mkdtemp(
      path.join(os.tmpdir(), "jobpilot-resume-"),
    );
    process.env.RESUME_FILE_PATH = path.join(
      temporaryDirectory,
      "candidate-resume.pdf",
    );
    await writeFile(process.env.RESUME_FILE_PATH, "%PDF-example");
  });

  afterEach(async () => {
    delete process.env.RESUME_FILE_PATH;
    await rm(temporaryDirectory, { force: true, recursive: true });
  });

  test("serves the configured resume as a private PDF response", async () => {
    const response = await GET();

    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.status).toBe(200);

    const bytes = new Uint8Array(await response.arrayBuffer());
    const header = new TextDecoder().decode(bytes.slice(0, 5));
    expect(header).toBe("%PDF-");
  });

  test("does not expose a bundled resume when the path is not configured", async () => {
    delete process.env.RESUME_FILE_PATH;

    const response = await GET();

    expect(response.status).toBe(503);
  });
});
