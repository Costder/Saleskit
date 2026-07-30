import { readFile } from "node:fs/promises";
import path from "node:path";

export const runtime = "nodejs";

export async function GET() {
  const configuredPath = process.env.RESUME_FILE_PATH?.trim();

  if (!configuredPath) {
    return Response.json(
      {
        error:
          "Resume not configured. Set RESUME_FILE_PATH to a local PDF outside the repository.",
      },
      { status: 503 },
    );
  }

  const resumePath = path.resolve(process.cwd(), configuredPath);

  if (path.extname(resumePath).toLowerCase() !== ".pdf") {
    return Response.json(
      { error: "RESUME_FILE_PATH must point to a PDF file." },
      { status: 500 },
    );
  }

  try {
    const resume = await readFile(resumePath);

    return new Response(resume, {
      headers: {
        "cache-control": "private, no-store",
        "content-disposition": 'inline; filename="candidate-resume.pdf"',
        "content-type": "application/pdf",
      },
    });
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      error.code === "ENOENT"
    ) {
      return Response.json(
        { error: "Configured resume file is missing." },
        { status: 503 },
      );
    }

    throw error;
  }
}
