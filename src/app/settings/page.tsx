import { connection } from "next/server";
import { AppShell } from "@/components/app-shell";
import { SettingsForm } from "@/components/settings-form";
import { getAppSettings } from "@/lib/settings-data";

export default async function SettingsPage() {
  await connection();
  const snapshot = await getAppSettings();

  return (
    <AppShell active="settings">
      <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5">
        <h1 className="text-[22px] font-semibold">Settings</h1>
        {snapshot.unavailableReason ? (
          <p className="mt-3 rounded-[var(--radius-control)] bg-[var(--warning-soft)] p-3 text-[14px] text-[var(--warning)]">
            Database unavailable: {snapshot.unavailableReason}
          </p>
        ) : null}
        <SettingsForm settings={snapshot.settings} />
      </section>
    </AppShell>
  );
}
