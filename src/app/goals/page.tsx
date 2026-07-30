import { connection } from "next/server";
import { AppShell } from "@/components/app-shell";
import { getPipelineSnapshot } from "@/lib/pipeline-data";
import { getAppSettings } from "@/lib/settings-data";

export default async function GoalsPage() {
  await connection();
  const [pipeline, settingsSnapshot] = await Promise.all([getPipelineSnapshot(), getAppSettings()]);
  const { settings } = settingsSnapshot;

  return (
    <AppShell active="goals">
      <div className="grid gap-4 lg:grid-cols-2">
        {pipeline.unavailableReason || settingsSnapshot.unavailableReason ? <section className="rounded-[var(--radius-card)] border border-[var(--warning)] bg-[var(--warning-soft)] p-4 text-[14px] text-[var(--warning)] lg:col-span-2">Database unavailable: {pipeline.unavailableReason ?? settingsSnapshot.unavailableReason}</section> : null}
        <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5">
          <h1 className="text-[22px] font-semibold">Outreach capacity</h1>
          <dl className="mt-5 grid grid-cols-2 gap-4">
            <div><dt className="text-[13px] text-[var(--text-muted)]">Weekly target</dt><dd className="mt-1 text-[28px] font-semibold tabular-nums">{pipeline.weeklyQuotaTarget}</dd></div>
            <div><dt className="text-[13px] text-[var(--text-muted)]">Sent this week</dt><dd className="mt-1 text-[28px] font-semibold tabular-nums">{pipeline.weeklySends}</dd></div>
            <div><dt className="text-[13px] text-[var(--text-muted)]">Daily cap</dt><dd className="mt-1 text-[28px] font-semibold tabular-nums">{settings.dailySendCap}</dd></div>
          </dl>
        </section>
        <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5">
          <h2 className="text-[22px] font-semibold">Sequence cadence</h2>
          <dl className="mt-5 grid grid-cols-2 gap-4 text-[14px]">
            {Object.entries(settings.sequenceDayOffsets).map(([step, day]) => <div key={step} className="border-t border-[var(--border)] pt-3"><dt className="capitalize text-[var(--text-muted)]">{step.replace("step", "Step ")}</dt><dd className="mt-1 font-semibold">Day {day}</dd></div>)}
          </dl>
        </section>
      </div>
    </AppShell>
  );
}
