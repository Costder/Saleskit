"use client";

import { useActionState } from "react";
import { initialSettingsActionState } from "@/app/settings/action-state";
import { saveSettingsAction } from "@/app/settings/actions";
import type { AppSettings } from "@/lib/settings-data";

function textList(values: string[]): string {
  return values.join("\n");
}

export function SettingsForm({ settings }: { settings: AppSettings }) {
  const [state, formAction, pending] = useActionState(
    saveSettingsAction,
    initialSettingsActionState,
  );

  return (
    <form action={formAction} className="mt-5 grid gap-4 md:grid-cols-2">
      <label className="block">
        <span className="text-[12px] font-medium text-[var(--text-muted)]">Weekly quota target</span>
        <input defaultValue={settings.weeklyQuotaTarget} min="1" name="weeklyQuotaTarget" type="number" className="mt-2 min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-subtle)] px-3 text-[14px]" />
      </label>
      <label className="block">
        <span className="text-[12px] font-medium text-[var(--text-muted)]">Daily send cap</span>
        <input defaultValue={settings.dailySendCap} min="1" name="dailySendCap" type="number" className="mt-2 min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-subtle)] px-3 text-[14px]" />
      </label>
      <label className="block md:col-span-2">
        <span className="text-[12px] font-medium text-[var(--text-muted)]">LLM provider</span>
        <select defaultValue={settings.llmProvider} name="llmProvider" className="mt-2 min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-subtle)] px-3 text-[14px]">
          <option value="openrouter">OpenRouter</option>
          <option value="openai">OpenAI Responses API</option>
          <option value="codex_local">Local Codex CLI (OAuth)</option>
        </select>
        <span className="mt-2 block text-[12px] text-[var(--text-secondary)]">
          Local Codex runs on this laptop through the signed-in ChatGPT Codex CLI and is unavailable from cloud jobs.
        </span>
      </label>
      {(["step1", "step2", "step3", "step4"] as const).map((step) => (
        <label className="block" key={step}>
          <span className="text-[12px] font-medium text-[var(--text-muted)]">{step.replace("step", "Step ")} delay (days)</span>
          <input defaultValue={settings.sequenceDayOffsets[step]} min="0" name={`sequence${step[0]?.toUpperCase()}${step.slice(1)}`} type="number" className="mt-2 min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-subtle)] px-3 text-[14px]" />
        </label>
      ))}
      <label className="block md:col-span-2">
        <span className="text-[12px] font-medium text-[var(--text-muted)]">Gmail alert senders</span>
        <textarea defaultValue={textList(settings.gmailLabelFilters.alertSenders)} name="gmailAlertSenders" rows={3} className="mt-2 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-subtle)] p-3 text-[14px]" />
      </label>
      <label className="block md:col-span-2">
        <span className="text-[12px] font-medium text-[var(--text-muted)]">Gmail reply queries</span>
        <textarea defaultValue={textList(settings.gmailLabelFilters.replySearchQueries)} name="gmailReplyQueries" rows={3} className="mt-2 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-subtle)] p-3 text-[14px]" />
      </label>
      <label className="block md:col-span-2">
        <span className="text-[12px] font-medium text-[var(--text-muted)]">Worker models</span>
        <textarea defaultValue={textList(settings.modelChoices.workers)} name="workerModels" rows={2} className="mt-2 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-subtle)] p-3 text-[14px]" />
      </label>
      <label className="block">
        <span className="text-[12px] font-medium text-[var(--text-muted)]">Manager model</span>
        <input defaultValue={settings.modelChoices.manager} name="managerModel" className="mt-2 min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-subtle)] px-3 text-[14px]" />
      </label>
      <label className="block">
        <span className="text-[12px] font-medium text-[var(--text-muted)]">Director model</span>
        <input defaultValue={settings.modelChoices.director} name="directorModel" className="mt-2 min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-subtle)] px-3 text-[14px]" />
      </label>
      <div className="flex flex-wrap items-center gap-3 md:col-span-2">
        <button type="submit" disabled={pending} className="min-h-11 rounded-[var(--radius-control)] bg-[var(--accent)] px-3 text-[14px] font-medium text-[var(--bg-surface)] disabled:cursor-not-allowed disabled:opacity-60">
          {pending ? "Saving..." : "Save settings"}
        </button>
        {state.status !== "idle" && state.message ? <p aria-live="polite" className={`text-[12px] ${state.status === "error" ? "text-[var(--danger)]" : "text-[var(--success)]"}`}>{state.message}</p> : null}
      </div>
    </form>
  );
}
