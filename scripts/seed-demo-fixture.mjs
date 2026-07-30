import nextEnv from "@next/env";
import pg from "pg";

nextEnv.loadEnvConfig(process.cwd());

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is required to seed the local demo fixture.");
}

const { Client } = pg;
const client = new Client({ connectionString: process.env.DATABASE_URL });

const ids = {
  aftercareLead: "10000000-0000-4000-8000-000000000002",
  aftercareTask: "10000000-0000-4000-8000-000000000012",
  draft: "10000000-0000-4000-8000-000000000021",
  profile: "10000000-0000-4000-8000-000000000031",
  researchLead: "10000000-0000-4000-8000-000000000001",
  researchRun: "10000000-0000-4000-8000-000000000041",
  researchTask: "10000000-0000-4000-8000-000000000011",
  draftTask: "10000000-0000-4000-8000-000000000013",
};

const qualification = {
  buyer: { value: true, note: "Demo fixture: the technical founder is the decision owner." },
  fit: { value: true, note: "Demo fixture: the role needs end-to-end AI product ownership." },
  pain: { value: true, note: "Demo fixture: production reliability is the stated problem." },
  timing: { value: true, note: "Demo fixture: the role is open for immediate work." },
};

const profileSnapshot = {
  name: "Demo ICP",
  profileText: "Demo fixture for a founder-led, AI-native team that needs an independent builder to turn a prototype into a reliable product with human oversight, measurable outcomes, and clear operational ownership.",
  problemsText: "Production AI reliability, workflow permissions, evaluation coverage, and integration work.",
  solutionsText: "Design and ship agent workflows, operational automation, monitoring, approvals, and recovery paths.",
  proofText: "Use demonstrable systems work, QA gates, and practical product execution.",
};

const evaluation = {
  fit_score: 91,
  recommendation: "pursue_now",
  summary: { text: "Demo fixture: the role matches an AI-native team that needs production workflow ownership.", source_ids: ["L1", "R1"] },
  matched_traits: [
    { text: "Demo fixture: the opportunity values independent technical and product execution.", source_ids: ["L1"] },
    { text: "Demo fixture: reliable agent workflows and integrations are central to the work.", source_ids: ["R1"] },
  ],
  problems_to_solve: [
    {
      problem: "Demo fixture: turn an early agent workflow into a reliable operational system.",
      how_you_can_help: "Design the workflow, permissions, monitoring, and recovery path from end to end.",
      evidence: { text: "Demo fixture research names production workflow reliability as the main need.", source_ids: ["R1"] },
    },
  ],
  offer: {
    positioning: "A builder who can own the technical and product path from prototype to dependable operation.",
    offer: "Ship one high-value AI workflow with observability, approval controls, and measured outcomes.",
    proof_to_use: "Show the QA gates, local telemetry, and human approval boundaries already shipped in JobPilot.",
    first_step: "Map the highest-cost manual workflow and define a two-week production proof with the founder.",
  },
  questions_to_ask: [
    "Which workflow is creating the most founder dependency today?",
    "What outcome would prove this role created value in the first 30 days?",
  ],
  risks: ["Demo fixture: confirm the product priority and decision owner before making a commitment."],
};

const researchNote = `## Demo fixture: company and opportunity research

This is synthetic local demo data. It does not describe a real company or opportunity.

## Company snapshot
Atlas AI is presented as a founder-led team moving an internal agent workflow toward reliable production use. [1]

## Likely problem
The team needs ownership across architecture, permissions, monitoring, approval controls, and product feedback loops. [1]

## Call questions
- Which workflow is consuming the most founder time today?
- What would make this workflow safe enough to depend on?
- Which user outcome should improve first?

## Close strategy
Offer a short production proof that connects one workflow to measurable time saved and controlled operations.

## Sources
[1] Demo fixture only - no external research was performed.`;

const qualityNote = `## Research quality check
Deterministic score: 100/100
Manager verdict: pass
Demo fixture only - no external research was performed.`;

const relationshipMilestones = [
  [0, "Confirm first priorities", "Confirm the first priority, owner, and working rhythm with the team.", "The first priority and owner are written down.", "Record the agreed priority, owner, and date."],
  [7, "Share first progress", "Share a concise progress update and ask what should change.", "The manager confirms direction or gives a specific correction.", "Record the update and feedback."],
  [30, "Review early value", "Review the first useful outcome, risk, and next priority.", "A concrete result and next priority are agreed.", "Record the result and next priority."],
  [60, "Check relationship health", "Ask for direct feedback on communication, ownership, and blockers.", "Feedback and a response plan are documented.", "Record feedback and the response plan."],
  [90, "Quarterly relationship review", "Review impact, feedback, and the next high-value objective.", "The next quarterly objective and success measure are agreed.", "Record the objective and success measure."],
];

function phoenixDate(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "America/Phoenix",
    year: "numeric",
  }).formatToParts(date);
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${value.year}-${value.month}-${value.day}`;
}

function addDays(date, days) {
  const value = new Date(`${date}T12:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

async function ensureLead({ id, company, roleTitle, sourceRef, stage, score, compNote }) {
  const result = await client.query(
    `insert into leads (id, company, role_title, role_track, location_type, source, source_url, source_ref, stage, stage_changed_at, score, qualification, comp_note)
     values ($1, $2, $3, 'fde', 'remote', 'manual', 'https://example.com/jobpilot-demo-fixture', $4, $5, now(), $6, $7::jsonb, $8)
     on conflict (source, source_ref) do update set
       company = excluded.company,
       role_title = excluded.role_title,
       stage = excluded.stage,
       stage_changed_at = excluded.stage_changed_at,
       score = excluded.score,
       qualification = excluded.qualification,
       comp_note = excluded.comp_note,
       updated_at = now()
     returning id`,
    [id, company, roleTitle, sourceRef, stage, score, JSON.stringify(qualification), compNote],
  );
  return result.rows[0].id;
}

async function run() {
  await client.connect();
  await client.query("begin");

  try {
    const researchLeadId = await ensureLead({
      id: ids.researchLead,
      company: "Demo fixture: Atlas AI",
      roleTitle: "Forward Deployed AI Engineer",
      sourceRef: "demo-fixture-atlas-ai",
      stage: "qualified",
      score: 91,
      compNote: "Synthetic local demo fixture. No real company or contact data.",
    });
    const aftercareLeadId = await ensureLead({
      id: ids.aftercareLead,
      company: "Demo fixture: Northstar Automation",
      roleTitle: "AI Product Systems Lead",
      sourceRef: "demo-fixture-northstar-automation",
      stage: "closed_won",
      score: 88,
      compNote: "Synthetic local demo fixture. No real company or contact data.",
    });

    await client.query(
      `insert into icp_profiles (id, name, profile_text, problems_text, solutions_text, proof_text, is_active)
       values ($1, $2, $3, $4, $5, $6, true)
       on conflict (id) do update set updated_at = now()`,
      [ids.profile, profileSnapshot.name, profileSnapshot.profileText, profileSnapshot.problemsText, profileSnapshot.solutionsText, profileSnapshot.proofText],
    );
    await client.query(
      `insert into tasks (id, lead_id, type, status, mandate, output_ref, priority, assigned_tier)
       values ($1, $2, 'research', 'approved', $3::jsonb, $4, 100, 'worker')
       on conflict (id) do update set lead_id = excluded.lead_id, status = excluded.status, output_ref = excluded.output_ref, updated_at = now()`,
      [ids.researchTask, researchLeadId, JSON.stringify({ objective: "Demo fixture research", inputRefs: [], outputSchemaId: "research.v1", rubricId: "research.rubric.v1", tokenBudget: 0 }), `research:${researchLeadId}`],
    );
    await client.query(
      `insert into tasks (id, lead_id, type, status, mandate, output_ref, priority, assigned_tier)
       values ($1, $2, 'draft', 'approved', $3::jsonb, $4, 90, 'worker')
       on conflict (id) do update set lead_id = excluded.lead_id, status = excluded.status, output_ref = excluded.output_ref, updated_at = now()`,
      [ids.draftTask, researchLeadId, JSON.stringify({ objective: "Demo fixture outreach", inputRefs: [], outputSchemaId: "draft.v1", rubricId: "draft.rubric.v1", tokenBudget: 0 }), `draft:${researchLeadId}:1`],
    );
    await client.query(
      `insert into tasks (id, lead_id, type, status, mandate, output_ref, priority, assigned_tier)
       values ($1, $2, 'aftercare', 'approved', $3::jsonb, $4, 80, 'worker')
       on conflict (id) do update set lead_id = excluded.lead_id, status = excluded.status, output_ref = excluded.output_ref, updated_at = now()`,
      [ids.aftercareTask, aftercareLeadId, JSON.stringify({ objective: "Demo fixture relationship plan", inputRefs: [], outputSchemaId: "aftercare.v2", rubricId: "aftercare.rubric.v2", tokenBudget: 0 }), `aftercare:${aftercareLeadId}`],
    );
    await client.query(
      `insert into agent_runs (id, job, task_id, lead_id, tier, model, provider, prompt_tokens, completion_tokens, prompt_chars, max_output_tokens, usage_source, cost_source, cost_usd, latency_ms, status)
       values ($1, 'demo-fixture', $2, $3, 'worker', 'demo-fixture/no-model-call', 'local_fixture', 0, 0, 0, 0, 'unavailable', 'unavailable', 0, 0, 'success')
       on conflict (id) do update set status = excluded.status, updated_at = now()`,
      [ids.researchRun, ids.researchTask, researchLeadId],
    );
    await client.query(
      `insert into notes (lead_id, author, kind, body)
       select $1, 'agent', $2, $3
       where not exists (select 1 from notes where lead_id = $1 and author = 'agent' and kind = $2)`,
      [researchLeadId, "company_research", researchNote],
    );
    await client.query(
      `insert into notes (lead_id, author, kind, body)
       select $1, 'agent', $2, $3
       where not exists (select 1 from notes where lead_id = $1 and author = 'agent' and kind = $2)`,
      [researchLeadId, "research_quality", qualityNote],
    );
    await client.query(
      `insert into reviews (task_id, reviewer_tier, verdict, rubric_scores, fix_instructions, agent_run_id)
       select $1, 'manager', 'pass', $2::jsonb, null, $3
       where not exists (select 1 from reviews where task_id = $1)`,
      [ids.researchTask, JSON.stringify({ fixture: { pass: true, reason: "Synthetic fixture is explicitly labeled and complete." } }), ids.researchRun],
    );
    await client.query(
      `insert into reviews (task_id, reviewer_tier, verdict, rubric_scores, fix_instructions, agent_run_id)
       select $1, 'manager', 'pass', $2::jsonb, null, $3
       where not exists (select 1 from reviews where task_id = $1)`,
      [ids.draftTask, JSON.stringify({ fixture: { pass: true, reason: "Synthetic fixture is explicitly labeled and human-gated." } }), ids.researchRun],
    );
    await client.query(
      `insert into drafts (id, lead_id, sequence_step, channel, subject, body, status, model, agent_run_id)
       values ($1, $2, 1, 'email', $3, $4, 'approved', 'demo-fixture/no-model-call', $5)
       on conflict (lead_id, sequence_step) do update set subject = excluded.subject, body = excluded.body, status = excluded.status, updated_at = now()`,
      [ids.draft, researchLeadId, "Demo fixture: a production workflow proof", "This is a synthetic local demo draft. I would start by mapping the workflow that currently creates the most founder dependency, then deliver one controlled production proof with clear ownership, monitoring, and an approval path. Would a short working session on that problem be useful?", ids.researchRun],
    );
    await client.query(
      `insert into icp_evaluations (profile_id, lead_id, profile_snapshot, evaluation, quality_score, manager_verdict, evaluated_at)
       select $1, $2, $3::jsonb, $4::jsonb, 100, 'pass', now()
       where not exists (select 1 from icp_evaluations where profile_id = $1 and lead_id = $2)`,
      [ids.profile, researchLeadId, JSON.stringify(profileSnapshot), JSON.stringify(evaluation)],
    );
    await client.query(
      `insert into reviews (task_id, reviewer_tier, verdict, rubric_scores, fix_instructions, agent_run_id)
       select $1, 'manager', 'pass', $2::jsonb, null, $3
       where not exists (select 1 from reviews where task_id = $1)`,
      [ids.aftercareTask, JSON.stringify({ fixture: { pass: true, reason: "Synthetic fixture is explicitly labeled and evidence-based." } }), ids.researchRun],
    );

    const today = phoenixDate(new Date());
    for (const [dayOffset, title, nextAction, successCriteria, evidenceToRecord] of relationshipMilestones) {
      await client.query(
        `insert into relationship_milestones (lead_id, source_task_id, plan_version, day_offset, due_date, relationship_target, owner, title, next_action, success_criteria, evidence_to_record, status)
         values ($1, $2, 1, $3, $4, 'Demo hiring team', 'You', $5, $6, $7, $8, 'open')
         on conflict (lead_id, plan_version, day_offset) do update set due_date = excluded.due_date, next_action = excluded.next_action, success_criteria = excluded.success_criteria, evidence_to_record = excluded.evidence_to_record, updated_at = now()`,
        [aftercareLeadId, ids.aftercareTask, dayOffset, addDays(today, dayOffset), title, nextAction, successCriteria, evidenceToRecord],
      );
    }

    await client.query("commit");
    console.log("Seeded two clearly labeled local demo fixtures. No model call or external message was sent.");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    await client.end();
  }
}

await run();
