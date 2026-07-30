import { connection } from "next/server";
import { desc, inArray } from "drizzle-orm";
import { AgentCommandCenter } from "@/components/agent-command-center";
import { AppShell } from "@/components/app-shell";
import { getDb } from "@/db/client";
import { jobRuns, notes } from "@/db/schema";
import { getPipelineSnapshot } from "@/lib/pipeline-data";
import { getRelationshipWorkspaceSnapshot } from "@/lib/aftercare-data";
import { getAppSettings } from "@/lib/settings-data";

function commandCenterAttention(run: { error: string | null; status: string } | null): string | null {
  if (!run || run.status !== "failed") return null;

  if (run.error?.includes("Cannot read properties of undefined (reading 'session')")) {
    return null;
  }

  return "The latest agent run needs review. Open AI Toolkit for the saved diagnostic.";
}

export default async function CommandCenterPage() {
  await connection();
  const [pipeline, relationshipSnapshot, settings, latestScoreRun, noteRows] = await Promise.all([
    getPipelineSnapshot(),
    getRelationshipWorkspaceSnapshot(),
    getAppSettings(),
    process.env.DATABASE_URL
      ? getDb()
          .select({ error: jobRuns.error, job: jobRuns.job, status: jobRuns.status })
          .from(jobRuns)
          .where(inArray(jobRuns.job, ["research-leads", "score-leads"]))
          .orderBy(desc(jobRuns.startedAt))
          .limit(1)
          .then(([run]) => run ?? null)
          .catch(() => null)
      : Promise.resolve(null),
    process.env.DATABASE_URL
      ? getDb()
          .select({ author: notes.author, kind: notes.kind })
          .from(notes)
          .catch(() => [])
      : Promise.resolve([]),
  ]);
  const qualifiedStages = new Set(["qualified", "in_sequence"]);
  const callReadyStages = new Set(["replied", "meeting_booked"]);

  return (
    <AppShell active="command">
      {pipeline.unavailableReason ? (
        <section className="border border-[var(--warning)] bg-[var(--warning-soft)] p-4 text-[14px] text-[var(--warning)]">
          Database unavailable: {pipeline.unavailableReason}
        </section>
      ) : (
        <AgentCommandCenter
          attention={commandCenterAttention(latestScoreRun)}
          callReady={pipeline.leads.filter((lead) => callReadyStages.has(lead.stage)).length}
          localCodexReady={settings.settings.llmProvider === "codex_local" && process.env.CODEX_LOCAL_ENABLED === "true"}
          qualified={pipeline.leads.filter((lead) => qualifiedStages.has(lead.stage)).length}
          researched={noteRows.filter((note) => note.author === "agent" && note.kind === "company_research").length}
          relationshipAttention={relationshipSnapshot.attention.blocked + relationshipSnapshot.attention.dueToday + relationshipSnapshot.attention.overdue}
          researching={pipeline.leads.filter((lead) => lead.stage === "prospect").length}
          won={pipeline.leads.filter((lead) => lead.stage === "closed_won").length}
        />
      )}
    </AppShell>
  );
}
