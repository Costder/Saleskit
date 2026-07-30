import Link from "next/link";
import { connection } from "next/server";
import { AppShell } from "@/components/app-shell";
import { modelForTier } from "@/lib/models";
import { getAppSettings } from "@/lib/settings-data";

const providerLabel = {
  codex_local: "Local Codex CLI (OAuth)",
  openai: "OpenAI Responses API",
  openrouter: "OpenRouter",
} as const;

export default async function IntegrationsPage() {
  await connection();
  const snapshot = await getAppSettings();
  const { settings } = snapshot;
  const localCodexEnabled = process.env.CODEX_LOCAL_ENABLED === "true";
  const effectiveModels = {
    director: modelForTier("director", settings.modelChoices, settings.llmProvider),
    manager: modelForTier("manager", settings.modelChoices, settings.llmProvider),
    worker: modelForTier("worker", settings.modelChoices, settings.llmProvider),
  };

  return (
    <AppShell active="integrations">
      <div className="grid gap-4 lg:grid-cols-2">
        {snapshot.unavailableReason ? <section className="rounded-[var(--radius-card)] border border-[var(--warning)] bg-[var(--warning-soft)] p-4 text-[14px] text-[var(--warning)] lg:col-span-2">Database unavailable: {snapshot.unavailableReason}</section> : null}
        <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5">
          <h1 className="text-[22px] font-semibold">AI provider</h1>
          <dl className="mt-4 space-y-3 text-[14px]">
            <div><dt className="text-[var(--text-muted)]">Provider</dt><dd className="mt-1 font-medium">{providerLabel[settings.llmProvider]}</dd></div>
            <div><dt className="text-[var(--text-muted)]">Director model</dt><dd className="mt-1 font-medium">{effectiveModels.director}</dd></div>
            <div><dt className="text-[var(--text-muted)]">Manager model</dt><dd className="mt-1 font-medium">{effectiveModels.manager}</dd></div>
            <div><dt className="text-[var(--text-muted)]">Worker model</dt><dd className="mt-1 font-medium">{effectiveModels.worker}</dd></div>
            <div><dt className="text-[var(--text-muted)]">Local Codex CLI</dt><dd className="mt-1 font-medium">{localCodexEnabled ? "Ready on this laptop" : "Not enabled"}</dd></div>
          </dl>
          <Link href="/settings" className="mt-5 inline-flex min-h-11 items-center text-[14px] font-medium text-[var(--accent)]">Configure AI provider</Link>
        </section>
        <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5">
          <h2 className="text-[22px] font-semibold">Gmail scanning</h2>
          <dl className="mt-4 space-y-3 text-[14px]">
            <div><dt className="text-[var(--text-muted)]">Alert senders</dt><dd className="mt-1 font-medium">{settings.gmailLabelFilters.alertSenders.length}</dd></div>
            <div><dt className="text-[var(--text-muted)]">Reply queries</dt><dd className="mt-1 font-medium">{settings.gmailLabelFilters.replySearchQueries.length}</dd></div>
            <div><dt className="text-[var(--text-muted)]">Daily send cap</dt><dd className="mt-1 font-medium">{settings.dailySendCap}</dd></div>
          </dl>
        </section>
      </div>
    </AppShell>
  );
}
