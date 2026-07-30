import { connection } from "next/server";
import { Check, X } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { GoldenEvalTrend } from "@/components/golden-eval-trend";
import { QuotaRing } from "@/components/quota-ring";
import { StatCard } from "@/components/stat-card";
import { getStatsDashboardSnapshot } from "@/lib/dashboard-data";
import { recordDirectorRecommendationDecision } from "./actions";

export default async function StatsPage() {
  await connection();
  const snapshot = await getStatsDashboardSnapshot();

  return (
    <AppShell active="stats">
      <div className="grid gap-4 lg:grid-cols-2" data-demo-focus="reports">
        {snapshot.unavailableReason ? (
          <section className="rounded-[var(--radius-card)] border border-[var(--warning)] bg-[var(--warning-soft)] p-4 text-[14px] text-[var(--warning)] lg:col-span-2">
            Database unavailable: {snapshot.unavailableReason}
          </section>
        ) : null}
        {snapshot.stats.map((metric) => (
          <StatCard key={metric.label} metric={metric} />
        ))}
        <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5">
          <h1 className="text-[22px] font-semibold">Spend by tier</h1>
          <div className="mt-5 flex items-center justify-center">
            <QuotaRing
              current={snapshot.spend.current}
              limit={snapshot.spend.limit}
              label={snapshot.spend.label}
              caption={snapshot.spend.caption}
              tone={snapshot.spend.tone}
            />
          </div>
          <div className="mt-4 grid gap-2 text-[14px] text-[var(--text-secondary)]">
            {snapshot.spend.breakdown.map((item) => (
              <p key={item}>{item}</p>
            ))}
          </div>
        </section>
        <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5">
          <h2 className="text-[14px] font-semibold">Cost per booked call</h2>
          <p className="mt-4 text-[30px] font-bold tabular-nums">
            {snapshot.costPerBookedCall.value}
          </p>
          <p className="mt-2 text-[14px] text-[var(--text-secondary)]">
            {snapshot.costPerBookedCall.body}
          </p>
        </section>
        <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5 lg:col-span-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 className="text-[14px] font-semibold">Usage and optimization</h2>
            <p className="text-[13px] text-[var(--text-secondary)]">{snapshot.usage.windowLabel}</p>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-4 border-y border-[var(--border)] py-4 sm:grid-cols-3 lg:grid-cols-5">
            <div>
              <dt className="text-[13px] text-[var(--text-secondary)]">Model calls</dt>
              <dd className="mt-1 text-[20px] font-semibold tabular-nums">{snapshot.usage.totals.runs}</dd>
            </div>
            <div>
              <dt className="text-[13px] text-[var(--text-secondary)]">Input tokens</dt>
              <dd className="mt-1 text-[20px] font-semibold tabular-nums">{snapshot.usage.totals.promptTokens.toLocaleString()}</dd>
            </div>
            <div>
              <dt className="text-[13px] text-[var(--text-secondary)]">Output tokens</dt>
              <dd className="mt-1 text-[20px] font-semibold tabular-nums">{snapshot.usage.totals.completionTokens.toLocaleString()}</dd>
            </div>
            <div>
              <dt className="text-[13px] text-[var(--text-secondary)]">Prompt characters</dt>
              <dd className="mt-1 text-[20px] font-semibold tabular-nums">{snapshot.usage.totals.promptChars.toLocaleString()}</dd>
            </div>
            <div>
              <dt className="text-[13px] text-[var(--text-secondary)]">Unmetered local Codex calls</dt>
              <dd className="mt-1 text-[20px] font-semibold tabular-nums">{snapshot.usage.totals.unmeteredRuns}</dd>
            </div>
          </dl>
          <div className="mt-4 grid gap-5 lg:grid-cols-2">
            <div>
              <h3 className="text-[13px] font-semibold">Models used</h3>
              <ul className="mt-2 divide-y divide-[var(--border)] text-[14px]">
                {snapshot.usage.models.length > 0 ? snapshot.usage.models.map((model) => (
                  <li key={`${model.provider}:${model.model}`} className="flex items-baseline justify-between gap-3 py-2">
                    <span className="min-w-0 truncate">{model.provider} / {model.model}</span>
                    <span className="shrink-0 tabular-nums text-[var(--text-secondary)]">
                      {model.runs} calls, ${model.costUsd.toFixed(2)}
                    </span>
                  </li>
                )) : <li className="py-2 text-[var(--text-secondary)]">No model runs in this window.</li>}
              </ul>
            </div>
            <div>
              <h3 className="text-[13px] font-semibold">Optimization signals</h3>
              <ul className="mt-2 divide-y divide-[var(--border)] text-[14px]">
                {snapshot.usage.alerts.map((alert) => (
                  <li key={alert.title} className="py-2">
                    <p className={alert.severity === "warning" ? "font-medium text-[var(--warning)]" : "font-medium"}>{alert.title}</p>
                    <p className="mt-1 text-[13px] leading-5 text-[var(--text-secondary)]">{alert.body}</p>
                  </li>
                ))}
                {snapshot.usage.recommendations.map((recommendation) => (
                  <li key={recommendation} className="py-2 text-[13px] leading-5 text-[var(--text-secondary)]">{recommendation}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>
        <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5">
          <h2 className="text-[14px] font-semibold">Golden eval trend</h2>
          <p
            aria-label={`Golden eval pass rate is ${snapshot.goldenEval.passRate}`}
            className="mt-4 text-[30px] font-bold tabular-nums"
          >
            {snapshot.goldenEval.passRate}
          </p>
          <p className="mt-2 text-[14px] text-[var(--text-secondary)]">
            {snapshot.goldenEval.label}
          </p>
          <GoldenEvalTrend data={snapshot.goldenEval.trend} />
          <div className="mt-4 grid gap-2 text-[14px] text-[var(--text-secondary)]">
            {snapshot.goldenEval.breakdown.map((item) => (
              <p key={item}>{item}</p>
            ))}
          </div>
        </section>
        <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5">
          <h2 className="text-[14px] font-semibold">Director report</h2>
          <p className="mt-3 text-[14px] leading-6 text-[var(--text-secondary)]">
            {snapshot.directorReport.summary}
          </p>
          <ul className="mt-4 space-y-3">
            {snapshot.directorReport.recommendations.map((item) => (
              <li
                key={item.title}
                className="rounded-[var(--radius-control)] border border-[var(--border)] p-3"
              >
                <p className="text-[14px] font-semibold">{item.title}</p>
                <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
                  {item.body}
                </p>
                {item.decision ? (
                  <p className="mt-3 text-[13px] font-medium text-[var(--text-secondary)]">
                    {item.decision === "approved" ? "Approved" : "Dismissed"}
                  </p>
                ) : item.artifactId && item.recommendationKey ? (
                  <form action={recordDirectorRecommendationDecision} className="mt-3 flex gap-2">
                    <input type="hidden" name="artifactId" value={item.artifactId} />
                    <input type="hidden" name="recommendationKey" value={item.recommendationKey} />
                    <button
                      type="submit"
                      name="decision"
                      value="approved"
                      className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] bg-[var(--accent)] px-3 text-[14px] font-semibold text-white"
                    >
                      <Check aria-hidden="true" size={16} />
                      Approve
                    </button>
                    <button
                      type="submit"
                      name="decision"
                      value="dismissed"
                      className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border)] px-3 text-[14px] font-semibold"
                    >
                      <X aria-hidden="true" size={16} />
                      Dismiss
                    </button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </AppShell>
  );
}
