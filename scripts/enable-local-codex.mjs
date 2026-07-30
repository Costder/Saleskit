import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const envPath = resolve(process.cwd(), ".env.local");
const current = await readFile(envPath, "utf8").catch((error) => {
  if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return "";
  throw error;
});
const withoutFlag = current
  .split(/\r?\n/)
  .filter((line) => !/^\s*CODEX_LOCAL_ENABLED\s*=/.test(line))
  .join("\n")
  .trimEnd();

await writeFile(
  envPath,
  `${withoutFlag}\nCODEX_LOCAL_ENABLED=true\n`,
  "utf8",
);

console.log("Local Codex execution is enabled in .env.local.");
