import Link from "next/link";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { DraftReviewCard } from "@/components/draft-review-card";
import { LeadNotes } from "@/components/lead-notes";
import { RelationshipMilestoneList } from "@/components/relationship-milestone-list";
import { LeadStageControl } from "@/components/lead-stage-control";
import { StageChip } from "@/components/stage-chip";
import { getLeadDetail, type LeadDetailTimelineItem } from "@/lib/lead-detail-data";

function displayTimelineItem(item: LeadDetailTimelineItem): string {
  if (item.type === "touch") {
    return item.body;
  }

  if (item.eventType === "note_added") return "You added a note.";
  if (item.eventType === "resume_click") return "Tracked resume opened.";
  if (item.eventType === "reply_detected") return "Reply detected.";
  if (item.eventType === "call_booked") return "Call booked.";
  if (item.eventType === "relationship_milestone_updated") {
    const action = typeof item.metadata.action === "string" ? item.metadata.action : "updated";
    const title = typeof item.metadata.milestoneTitle === "string" ? item.metadata.milestoneTitle : "relationship task";
    return `Relationship task ${action}: ${title}.`;
  }

  const reason = typeof item.metadata.reason === "string" ? item.metadata.reason : null;
  const from = typeof item.metadata.from === "string" ? item.metadata.from : null;
  const to = typeof item.metadata.to === "string" ? item.metadata.to : null;

  if (from && to) {
    return `Stage changed from ${from} to ${to}${reason ? ` (${reason})` : ""}.`;
  }

  return reason ? `Event: ${reason}.` : "Pipeline event recorded.";
}

function timeLabel(value: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(value);
}

function fitLabel(value: "not_a_fit" | "pursue_now" | "research_more"): string {
  if (value === "pursue_now") return "Strong fit";
  if (value === "research_more") return "Possible fit";
  return "Not a fit";
}

const noteLabel = {
  aftercare: "Aftercare plan",
  ai_watchout: "AI watchout",
  company_research: "Company and opportunity research",
  general: "Note",
  inbound_packet: "Inbound opportunity plan",
  inbound_quality: "Inbound quality check",
  inbound_response: "Suggested inbound reply",
  post_call: "Post-call note",
  pre_call: "Pre-call note",
  research_quality: "Research quality check",
} as const;

export default async function LeadDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();
  const { id } = await params;
  const snapshot = await getLeadDetail(id);

  if (!snapshot.lead && !snapshot.unavailableReason) {
    notFound();
  }

  if (!snapshot.lead) {
    return (
      <AppShell active="pipeline">
        <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5">
          <h1 className="text-[22px] font-semibold">Lead detail unavailable</h1>
          <p className="mt-2 text-[14px] text-[var(--text-secondary)]">
            {snapshot.unavailableReason}
          </p>
        </section>
      </AppShell>
    );
  }

  const { lead } = snapshot;
  const nextRelationshipMilestone = snapshot.relationship?.milestones.find(
    (milestone) => milestone.attention !== "completed",
  );

  return (
    <AppShell active="pipeline">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-[12px] font-medium text-[var(--text-muted)]">
                  Lead detail
                </p>
                <h1 className="mt-2 text-[22px] font-semibold leading-tight">
                  {lead.company}
                </h1>
                <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
                  {lead.contactName ?? "Hiring team"}
                  {lead.contactRole ? `, ${lead.contactRole}` : ""} - {lead.roleTitle}
                </p>
              </div>
              <StageChip stage={lead.stage} />
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <a
                href="/resume"
                className="inline-flex min-h-11 items-center rounded-[var(--radius-control)] border border-[var(--border)] px-3 text-[14px] font-medium text-[var(--text-secondary)]"
              >
                Canonical resume
              </a>
              <Link
                href={`/r/${lead.id}`}
                prefetch={false}
                className="inline-flex min-h-11 items-center rounded-[var(--radius-control)] border border-[var(--border)] px-3 text-[14px] font-medium text-[var(--text-secondary)]"
              >
                Tracked resume
              </Link>
              <Link
                href={`/ideal-customer?lead=${lead.id}`}
                className="inline-flex min-h-11 items-center rounded-[var(--radius-control)] border border-[var(--border)] px-3 text-[14px] font-medium text-[var(--text-secondary)]"
              >
                Check fit
              </Link>
              {lead.source !== "inbound" ? (
                <a
                  href={lead.officialApplyUrl ?? lead.sourceUrl}
                  rel="noreferrer"
                  target="_blank"
                  className="inline-flex min-h-11 items-center rounded-[var(--radius-control)] border border-[var(--border)] px-3 text-[14px] font-medium text-[var(--text-secondary)]"
                >
                  Source listing
                </a>
              ) : null}
            </div>
            <div className="mt-3">
              <LeadStageControl leadId={lead.id} stage={lead.stage} />
            </div>
          </section>

          {snapshot.relationship ? (
            <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-[18px] font-semibold">Relationship plan</h2>
                  <p className="mt-1 text-[14px] leading-6 text-[var(--text-secondary)]">
                    One clear action at a time. Mark it done with proof, move the date, or flag a real blocker.
                  </p>
                </div>
                <Link href="/aftercare" className="inline-flex min-h-11 items-center rounded-[var(--radius-control)] border border-[var(--border)] px-3 text-[14px] font-medium text-[var(--text-secondary)]">
                  All relationships
                </Link>
              </div>
              {nextRelationshipMilestone ? (
                <p className="mt-4 border-l-2 border-[var(--accent)] pl-3 text-[14px] leading-6 text-[var(--text-secondary)]">
                  <span className="font-semibold text-[var(--text-primary)]">Do this next: </span>
                  {nextRelationshipMilestone.nextAction}
                </p>
              ) : (
                <p className="mt-4 border-l-2 border-[var(--success)] pl-3 text-[14px] leading-6 text-[var(--success)]">
                  Every planned relationship task is complete.
                </p>
              )}
              <RelationshipMilestoneList leadId={lead.id} milestones={snapshot.relationship.milestones} />
            </section>
          ) : lead.stage === "closed_won" ? (
            <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5">
              <h2 className="text-[18px] font-semibold">Relationship plan</h2>
              <p className="mt-2 text-[14px] leading-6 text-[var(--text-secondary)]">
                Create the first 90-day relationship plan. JobPilot will prepare milestones for days 0, 7, 30, 60, and 90, then you stay in charge of every action.
              </p>
              <Link href="/command-center" className="mt-4 inline-flex min-h-11 items-center rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-[14px] font-medium text-[var(--bg-surface)]">
                Create relationship plan
              </Link>
            </section>
          ) : null}

          {snapshot.draft ? (
            <DraftReviewCard draft={snapshot.draft} />
          ) : (
            <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5">
              <h2 className="text-[14px] font-semibold">Draft</h2>
              <p className="mt-2 text-[14px] text-[var(--text-secondary)]">
                No Manager-approved draft is awaiting review.
              </p>
            </section>
          )}

          {snapshot.research ? (
            <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5" data-demo-focus="lead-research">
              <h2 className="text-[14px] font-semibold">Research packet</h2>
              <p className="mt-3 whitespace-pre-wrap text-[14px] leading-6 text-[var(--text-secondary)]">
                {snapshot.research.body}
              </p>
              {snapshot.research.quality ? (
                <div className="mt-4 border-t border-[var(--border)] pt-4">
                  <h3 className="text-[13px] font-semibold">Quality check</h3>
                  <p className="mt-2 whitespace-pre-wrap text-[13px] leading-6 text-[var(--text-secondary)]">
                    {snapshot.research.quality}
                  </p>
                </div>
              ) : null}
            </section>
          ) : null}

          {snapshot.icpEvaluation ? (
            <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-[14px] font-semibold">Target and fit</h2>
                  <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
                    {fitLabel(snapshot.icpEvaluation.evaluation.recommendation)} | Manager QA {snapshot.icpEvaluation.qualityScore}/100
                  </p>
                </div>
                <p className="text-[22px] font-semibold tabular-nums">{snapshot.icpEvaluation.evaluation.fit_score}/100</p>
              </div>
              <p className="mt-3 text-[14px] leading-6 text-[var(--text-secondary)]">
                {snapshot.icpEvaluation.evaluation.summary.text}
              </p>
              <div className="mt-4 border-t border-[var(--border)] pt-4">
                <h3 className="text-[13px] font-semibold">Problems you can solve</h3>
                <ul className="mt-2 space-y-3 text-[14px] leading-6 text-[var(--text-secondary)]">
                  {snapshot.icpEvaluation.evaluation.problems_to_solve.map((problem) => (
                    <li key={problem.problem}>
                      <p>{problem.problem}</p>
                      <p className="mt-1 text-[13px]">How you help: {problem.how_you_can_help}</p>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="mt-4 border-t border-[var(--border)] pt-4">
                <h3 className="text-[13px] font-semibold">Offer to make</h3>
                <p className="mt-2 text-[14px] leading-6 text-[var(--text-secondary)]">{snapshot.icpEvaluation.evaluation.offer.positioning}</p>
                <p className="mt-2 text-[14px] leading-6 text-[var(--text-secondary)]">{snapshot.icpEvaluation.evaluation.offer.offer}</p>
                <p className="mt-2 text-[13px] leading-6 text-[var(--text-secondary)]">Proof: {snapshot.icpEvaluation.evaluation.offer.proof_to_use}</p>
              </div>
              <div className="mt-4 border-t border-[var(--border)] pt-4">
                <h3 className="text-[13px] font-semibold">Questions to ask</h3>
                <ul className="mt-2 space-y-2 text-[14px] leading-6 text-[var(--text-secondary)]">
                  {snapshot.icpEvaluation.evaluation.questions_to_ask.map((question) => <li key={question}>- {question}</li>)}
                </ul>
              </div>
            </section>
          ) : null}

          {snapshot.inbound ? (
            <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5">
              <h2 className="text-[14px] font-semibold">Incoming opportunity plan</h2>
              <p className="mt-2 text-[13px] text-[var(--text-secondary)]">
                Review the prepared reply, call questions, and close plan before taking action.
              </p>
              <p className="mt-3 whitespace-pre-wrap text-[14px] leading-6 text-[var(--text-secondary)]">
                {snapshot.inbound.packet}
              </p>
              {snapshot.inbound.response ? (
                <div className="mt-4 border-t border-[var(--border)] pt-4">
                  <h3 className="text-[13px] font-semibold">Suggested reply</h3>
                  <p className="mt-2 whitespace-pre-wrap text-[14px] leading-6 text-[var(--text-secondary)]">
                    {snapshot.inbound.response}
                  </p>
                </div>
              ) : null}
              {snapshot.inbound.quality ? (
                <div className="mt-4 border-t border-[var(--border)] pt-4">
                  <h3 className="text-[13px] font-semibold">Quality check</h3>
                  <p className="mt-2 whitespace-pre-wrap text-[13px] leading-6 text-[var(--text-secondary)]">
                    {snapshot.inbound.quality}
                  </p>
                </div>
              ) : null}
            </section>
          ) : null}

          <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5">
            <h2 className="text-[14px] font-semibold">Timeline</h2>
            {snapshot.timeline.length ? (
              <ol className="mt-3 space-y-3">
                {snapshot.timeline.map((item) => (
                  <li key={item.id} className="border-l-2 border-[var(--border)] pl-3">
                    <p className="text-[14px] text-[var(--text-secondary)]">
                      {displayTimelineItem(item)}
                    </p>
                    <p className="mt-1 text-[12px] text-[var(--text-muted)]">
                      {timeLabel(item.occurredAt)}
                    </p>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-2 text-[14px] text-[var(--text-secondary)]">
                No activity has been logged for this lead.
              </p>
            )}
          </section>

          <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5">
            <h2 className="text-[14px] font-semibold">Brief</h2>
            {snapshot.brief ? (
              <>
                {snapshot.brief.stale ? (
                  <p className="mt-2 text-[12px] text-[var(--warning)]">Brief needs refresh.</p>
                ) : null}
                <p className="mt-3 whitespace-pre-wrap text-[14px] leading-6 text-[var(--text-secondary)]">
                  {snapshot.brief.bodyMd}
                </p>
              </>
            ) : (
              <p className="mt-2 text-[14px] text-[var(--text-secondary)]">
                No brief has been approved for this lead yet.
              </p>
            )}
          </section>
        </div>
        <aside className="space-y-4">
          <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] md:p-5">
            <h2 className="text-[14px] font-semibold">Notes</h2>
            <LeadNotes leadId={lead.id} />
            {snapshot.notes.length ? (
              <ul className="mt-3 space-y-3">
                {snapshot.notes.map((note) => (
                  <li
                    key={note.id}
                    className={`border-l-2 pl-3 ${
                      note.kind === "ai_watchout"
                        ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                        : "border-[var(--border)]"
                    }`}
                  >
                    <p className="text-[12px] font-semibold text-[var(--text-muted)]">{noteLabel[note.kind]}</p>
                    <p className="whitespace-pre-wrap text-[14px] leading-6 text-[var(--text-secondary)]">{note.body}</p>
                    <p className="mt-1 text-[12px] text-[var(--text-muted)]">
                      {note.author} - {timeLabel(note.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-[14px] text-[var(--text-secondary)]">
                No notes have been logged for this lead.
              </p>
            )}
          </section>
        </aside>
      </div>
    </AppShell>
  );
}
