"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { addAndEvaluateIcpTargetAction, evaluateIcpLeadAction, saveIcpProfileAction } from "@/app/ideal-customer/actions";
import { initialIcpActionState } from "@/app/ideal-customer/action-state";
import type { IcpWorkspaceSnapshot } from "@/lib/icp-data";

function ActionMessage({ message, status }: { message: string | null; status: "error" | "idle" | "success" | "warning" }) {
  if (!message || status === "idle") return null;
  const tone = status === "error" ? "text-[var(--danger)]" : status === "warning" ? "text-[var(--warning)]" : "text-[var(--success)]";
  return <p aria-live="polite" className={`mt-2 text-[13px] ${tone}`}>{message}</p>;
}

function recommendationLabel(value: "not_a_fit" | "pursue_now" | "research_more"): string {
  if (value === "pursue_now") return "Strong fit";
  if (value === "research_more") return "Possible fit";
  return "Not a fit";
}

export function IdealCustomerWorkspace({
  snapshot,
  selectedLeadId,
}: {
  selectedLeadId: string | null;
  snapshot: IcpWorkspaceSnapshot;
}) {
  const [saveState, saveAction, saving] = useActionState(saveIcpProfileAction, initialIcpActionState);
  const [evaluationState, evaluationAction, evaluating] = useActionState(evaluateIcpLeadAction, initialIcpActionState);
  const [quickTargetState, quickTargetAction, creatingTarget] = useActionState(addAndEvaluateIcpTargetAction, initialIcpActionState);
  const [leadSearch, setLeadSearch] = useState("");
  const [selectedLead, setSelectedLead] = useState(selectedLeadId ?? "");
  const hasSavedProfile = snapshot.profile.id !== null;
  const visibleLeads = useMemo(() => {
    const search = leadSearch.trim().toLowerCase();
    return snapshot.leads
      .filter((lead) => [lead.company, lead.contactName, lead.contactRole, lead.roleTitle].some((value) => value?.toLowerCase().includes(search)))
      .slice(0, 20);
  }, [leadSearch, snapshot.leads]);

  return (
    <div className="space-y-7" data-demo-focus="target-and-fit">
      <section className="border-y border-[var(--border)] py-4">
        <h2 className="text-[18px] font-semibold">1. Describe your ideal customer</h2>
        <p className="mt-1 max-w-3xl text-[14px] leading-6 text-[var(--text-secondary)]">
          Your profile is local to this laptop. Paste it, or upload a plain-text file. Then add the problems you solve so the offer guidance sounds like you.
        </p>
        <form action={saveAction} encType="multipart/form-data" className="mt-4 grid gap-4 md:grid-cols-2">
          <label className="block">
            <span className="text-[12px] font-medium text-[var(--text-muted)]">Profile name</span>
            <input defaultValue={snapshot.profile.name} name="name" required className="mt-1 min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-[14px]" />
          </label>
          <label className="block">
            <span className="text-[12px] font-medium text-[var(--text-muted)]">Upload profile (optional)</span>
            <input accept=".md,.txt,text/markdown,text/plain" name="profileUpload" type="file" className="mt-1 block min-h-11 w-full text-[14px]" />
          </label>
          <label className="block md:col-span-2">
            <span className="text-[12px] font-medium text-[var(--text-muted)]">Ideal customer profile</span>
            <textarea defaultValue={snapshot.profile.profileText} name="profileText" required rows={11} className="mt-1 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] p-3 text-[14px] leading-6" />
          </label>
          <label className="block">
            <span className="text-[12px] font-medium text-[var(--text-muted)]">Problems I solve</span>
            <textarea defaultValue={snapshot.profile.problemsText} name="problemsText" placeholder="One problem per line" rows={6} className="mt-1 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] p-3 text-[14px] leading-6" />
          </label>
          <label className="block">
            <span className="text-[12px] font-medium text-[var(--text-muted)]">How I help</span>
            <textarea defaultValue={snapshot.profile.solutionsText} name="solutionsText" placeholder="One practical solution per line" rows={6} className="mt-1 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] p-3 text-[14px] leading-6" />
          </label>
          <label className="block md:col-span-2">
            <span className="text-[12px] font-medium text-[var(--text-muted)]">Proof I can show</span>
            <textarea defaultValue={snapshot.profile.proofText} name="proofText" placeholder="Projects, results, or examples you can honestly show" rows={4} className="mt-1 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] p-3 text-[14px] leading-6" />
          </label>
          <div className="md:col-span-2">
            <button type="submit" disabled={saving} className="min-h-11 rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-[14px] font-medium text-[var(--bg-surface)] disabled:cursor-not-allowed disabled:opacity-60">
              {saving ? "Saving..." : "Save my ideal customer"}
            </button>
            <ActionMessage message={saveState.message} status={saveState.status} />
          </div>
        </form>
      </section>

      <section className="border-y border-[var(--border)] py-4">
        <h2 className="text-[18px] font-semibold">2. Check one person or company</h2>
        <p className="mt-1 text-[14px] leading-6 text-[var(--text-secondary)]">
          Pick someone already in your pipeline. JobPilot uses the lead record and saved research, checks its own work, and does not change the pipeline.
        </p>
        <form action={evaluationAction} className="mt-4 grid max-w-2xl gap-3 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="text-[12px] font-medium text-[var(--text-muted)]">Find a saved lead</span>
            <input value={leadSearch} onChange={(event) => setLeadSearch(event.target.value)} placeholder="Type a company or person name" className="mt-1 min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-[14px]" />
          </label>
          <label className="block min-w-0 flex-1">
            <span className="text-[12px] font-medium text-[var(--text-muted)]">Person or company</span>
            <select name="leadId" required value={selectedLead} onChange={(event) => setSelectedLead(event.target.value)} className="mt-1 min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-[14px]">
              <option value="" disabled>Choose a lead</option>
              {visibleLeads.map((lead) => (
                <option key={lead.id} value={lead.id}>
                  {lead.company} - {lead.contactName ?? "Hiring team"}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" disabled={!hasSavedProfile || evaluating || snapshot.leads.length === 0 || !selectedLead} className="min-h-11 self-end rounded-[var(--radius-control)] border border-[var(--border)] px-4 text-[14px] font-medium text-[var(--text-secondary)] disabled:cursor-not-allowed disabled:opacity-60">
            {evaluating ? "Checking..." : "Check fit"}
          </button>
        </form>
        {!snapshot.leads.length ? (
          <Link href="/pipeline?new=1" className="mt-3 inline-flex min-h-11 items-center text-[14px] font-medium text-[var(--accent)]">Add a person or company first</Link>
        ) : null}
        <ActionMessage message={evaluationState.message} status={evaluationState.status} />
        <details className="mt-5 border-t border-[var(--border)] pt-4">
          <summary className="cursor-pointer text-[14px] font-medium text-[var(--accent)]">Add a person or company not in the pipeline</summary>
          <form action={quickTargetAction} className="mt-4 grid max-w-2xl gap-3 md:grid-cols-2">
            <label className="block">
              <span className="text-[12px] font-medium text-[var(--text-muted)]">Company</span>
              <input name="company" required className="mt-1 min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-[14px]" />
            </label>
            <label className="block">
              <span className="text-[12px] font-medium text-[var(--text-muted)]">Person (optional)</span>
              <input name="contactName" className="mt-1 min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-[14px]" />
            </label>
            <label className="block md:col-span-2">
              <span className="text-[12px] font-medium text-[var(--text-muted)]">What do you know about them?</span>
              <textarea name="context" required placeholder="Paste a job post, founder note, company description, or your own notes." rows={5} className="mt-1 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] p-3 text-[14px] leading-6" />
            </label>
            <input name="contactRole" type="hidden" value="Founder or company contact" />
            <div className="md:col-span-2">
              <button type="submit" disabled={!hasSavedProfile || creatingTarget} className="min-h-11 rounded-[var(--radius-control)] border border-[var(--border)] px-4 text-[14px] font-medium text-[var(--text-secondary)] disabled:cursor-not-allowed disabled:opacity-60">
                {creatingTarget ? "Checking..." : "Add and check fit"}
              </button>
              <ActionMessage message={quickTargetState.message} status={quickTargetState.status} />
            </div>
          </form>
        </details>
      </section>

      <section className="border-y border-[var(--border)] py-4">
        <h2 className="text-[18px] font-semibold">3. Review your fit checks</h2>
        {snapshot.evaluations.length ? (
          <ul className="mt-3 divide-y divide-[var(--border)]">
            {snapshot.evaluations.map((evaluation) => (
              <li key={evaluation.id} className="flex flex-wrap items-start justify-between gap-3 py-4">
                <div className="min-w-0">
                  <Link href={`/leads/${evaluation.leadId}`} className="font-medium text-[var(--accent)]">{evaluation.company}</Link>
                  <p className="mt-1 text-[13px] text-[var(--text-secondary)]">{evaluation.roleTitle}</p>
                  <p className="mt-2 max-w-2xl text-[14px] leading-6 text-[var(--text-secondary)]">{evaluation.summary}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-[16px] font-semibold">{evaluation.score}/100</p>
                  <p className="mt-1 text-[12px] text-[var(--text-muted)]">{recommendationLabel(evaluation.recommendation)} | QA {evaluation.qualityScore}/100</p>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-[14px] text-[var(--text-secondary)]">No fit checks yet.</p>
        )}
      </section>
    </div>
  );
}
