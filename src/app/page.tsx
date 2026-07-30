import { connection } from "next/server";
import Link from "next/link";
import { ActivityFeed } from "@/components/activity-feed";
import { AgentRoster } from "@/components/agent-roster";
import { AppShell } from "@/components/app-shell";
import { PipelineBoard } from "@/components/pipeline-board";
import { QuotaRing } from "@/components/quota-ring";
import { StatCard } from "@/components/stat-card";
import { getTodayDailyDigest } from "@/lib/daily-digest-data";
import { getRelationshipWorkspaceSnapshot } from "@/lib/aftercare-data";
import { getOpsDashboardSnapshot, getStatsDashboardSnapshot } from "@/lib/dashboard-data";
import { getPipelineSnapshot } from "@/lib/pipeline-data";

function Card({
  children,
  title,
}: {
  children: React.ReactNode;
  title: string;
}) {
  return (
    <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5">
      <h2 className="mb-4 text-[14px] font-semibold text-[var(--text-primary)]">
        {title}
      </h2>
      {children}
    </section>
  );
}

export default async function Home() {
  await connection();
  const [digestSnapshot, opsSnapshot, pipelineSnapshot, relationshipSnapshot, statsSnapshot] =
    await Promise.all([
      getTodayDailyDigest(),
      getOpsDashboardSnapshot(),
      getPipelineSnapshot(),
      getRelationshipWorkspaceSnapshot(),
      getStatsDashboardSnapshot(),
    ]);
  const nextRelationship = relationshipSnapshot.relationships[0] ?? null;

  return (
    <AppShell active="home">
      <div className="mb-4 xl:hidden">
        <h1 className="text-[22px] font-semibold leading-tight">Overview</h1>
        <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
          Your mission. Our agents. Maximum impact.
        </p>
      </div>
      <section className="mb-4 border-y border-[var(--border)] py-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[12px] font-medium uppercase text-[var(--accent)]">Do this next</p>
            <h2 className="mt-1 text-[18px] font-semibold">
              {nextRelationship ? `${nextRelationship.company}: ${nextRelationship.nextMilestone.title}` : "No relationship task needs attention"}
            </h2>
            <p className="mt-1 max-w-3xl text-[14px] leading-6 text-[var(--text-secondary)]">
              {nextRelationship
                ? nextRelationship.nextMilestone.nextAction
                : "When an opportunity is accepted, JobPilot creates a quality-checked relationship plan with dated actions and proof to save."}
            </p>
          </div>
          <Link
            href={nextRelationship ? `/leads/${nextRelationship.leadId}` : "/aftercare"}
            className="inline-flex min-h-11 shrink-0 items-center rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-[14px] font-medium text-[var(--bg-surface)]"
          >
            {nextRelationship ? "Open relationship plan" : "Open relationship care"}
          </Link>
        </div>
      </section>
      <section
        aria-label="Weekly metrics"
        className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5"
      >
        {statsSnapshot.stats.map((metric) => (
          <div key={metric.label} className="min-w-0 last:col-span-2 md:last:col-span-1">
            <StatCard className="min-w-0" metric={metric} />
          </div>
        ))}
      </section>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4">
          {pipelineSnapshot.unavailableReason ? (
            <section className="rounded-[var(--radius-card)] border border-[var(--warning)] bg-[var(--warning-soft)] p-4 text-[14px] text-[var(--warning)]">
              Database unavailable: {pipelineSnapshot.unavailableReason}
            </section>
          ) : null}
          <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-3 shadow-[var(--shadow-card)] md:p-4">
            <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-[22px] font-semibold leading-tight">Pipeline</h2>
            </header>
            <PipelineBoard leads={pipelineSnapshot.leads} />
          </section>
          <AgentRoster agents={opsSnapshot.agents} />
        </div>
        <aside className="space-y-4">
          <Card title="Today's digest">
            {digestSnapshot.digest ? (
              <>
                <p className="text-[14px] leading-6 text-[var(--text-secondary)]">
                  {digestSnapshot.digest.narrative}
                </p>
                <dl className="mt-4 grid grid-cols-2 gap-3 text-[12px]">
                  <div>
                    <dt className="text-[var(--text-muted)]">Drafts</dt>
                    <dd className="mt-1 font-semibold tabular-nums">
                      {digestSnapshot.digest.queueSummary.pendingDrafts}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--text-muted)]">Queue</dt>
                    <dd className="mt-1 font-semibold tabular-nums">
                      {digestSnapshot.digest.queueSummary.queued}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--text-muted)]">Approved</dt>
                    <dd className="mt-1 font-semibold tabular-nums">
                      {digestSnapshot.digest.queueSummary.approved}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--text-muted)]">Attention</dt>
                    <dd className="mt-1 font-semibold tabular-nums">
                      {digestSnapshot.digest.queueSummary.attention}
                    </dd>
                  </div>
                </dl>
              </>
            ) : (
              <p className="text-[14px] leading-6 text-[var(--text-secondary)]">
                {digestSnapshot.unavailableReason ?? "No daily digest has been generated yet."}
              </p>
            )}
          </Card>
          <Card title="Weekly quota">
            <QuotaRing
              current={pipelineSnapshot.weeklySends}
              limit={pipelineSnapshot.weeklyQuotaTarget}
              label="Weekly quota"
              caption="Live weekly sends"
            />
          </Card>
          {opsSnapshot.activity.length ? (
            <ActivityFeed items={opsSnapshot.activity} />
          ) : (
            <Card title="Live activity">
              <p className="text-[14px] text-[var(--text-secondary)]">
                No reply, resume-click, or call activity has been logged yet.
              </p>
            </Card>
          )}
          <Card title="Token spend">
            <QuotaRing
              current={statsSnapshot.spend.current}
              limit={statsSnapshot.spend.limit}
              label="Token spend"
              caption={statsSnapshot.spend.caption}
              size="small"
              tone={statsSnapshot.spend.tone}
            />
          </Card>
        </aside>
      </div>
    </AppShell>
  );
}
