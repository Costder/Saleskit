import { readFileSync } from "node:fs";
import path from "node:path";
import type { MetadataRoute } from "next";

function cssToken(name: string, fallback: string): string {
  const tokensPath = path.join(process.cwd(), "styles", "tokens.css");
  const tokens = readFileSync(tokensPath, "utf8");
  const match = tokens.match(new RegExp(`--${name}:\\s*([^;]+);`));
  return match?.[1]?.trim() ?? fallback;
}

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "JobPilot Mission Control",
    short_name: "JobPilot",
    description: "Personal job-search CRM and agent pipeline.",
    start_url: "/",
    display: "standalone",
    background_color: cssToken("bg-canvas", "Canvas"),
    theme_color: cssToken("accent", "Highlight"),
    icons: [
      {
        src: "/favicon.ico",
        sizes: "any",
        type: "image/x-icon",
      },
    ],
  };
}
