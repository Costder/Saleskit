import { timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { and, eq, sql } from "drizzle-orm";
import type { getDb } from "@/db/client";
import {
  agentRuns,
  briefs,
  dailyDigests,
  drafts,
  events,
  icpEvaluations,
  icpProfiles,
  inboundIntakes,
  leads,
  notes,
  relationshipMilestones,
  reviews,
  settings,
  systemArtifacts,
  tasks,
  touches,
  type TaskMandate,
} from "@/db/schema";
import {
  isMonthlyBudgetExceeded,
  monthlyBudgetLimitUsd,
} from "./budget";
import { buildBriefFromResearchPacket } from "./brief-builder";
import {
  buildBriefResearchPacket,
  type BriefResearchLeadInput,
  type BriefResearchPacket,
} from "./brief-research";
import {
  getGmailMessageEnvelope,
  getGmailMessageText,
  listGmailMessageIds,
  refreshGmailAccessToken,
} from "./gmail-client";
import { parseJobAlertEmail } from "./gmail-parser";
import {
  buildGmailPollingQueries,
  detectReplyTarget,
  extractEmailAddress,
} from "./gmail-scanner";
import { decryptGmailRefreshToken } from "./gmail-token";
import {
  buildDailyDigestSnapshot,
  deterministicDigestNarrative,
  phoenixDate,
  validateDailyDigestNarrative,
  type DailyDigestSnapshot,
} from "./daily-digest";
import { buildDraft, type BuiltDraft, type DraftInput, type DraftLeadInput } from "./drafter";
import { fetchHnWhoIsHiringLeadCandidates } from "./hn-ingest";
import { upsertLeadCandidates, type IngestLeadCandidate } from "./lead-ingest";
import { callLlmWithUsage, type AgentRunRecord, type LlmProvider } from "./llm";
import { parseManagerReview, type ManagerReview } from "./manager-review";
import { modelForTier } from "./models";
import { formatOpportunityResearch, parseOpportunityResearch } from "./opportunity-research";
import {
  evaluateAftercarePlan,
  formatAftercarePlan,
  formatAftercareQualityReport,
  parseAftercarePlan,
  relationshipDueDate,
  type AftercarePlan,
  type AftercareQualityReport,
} from "./aftercare";
import {
  evaluateOpportunityResearch,
  formatResearchQualityReport,
  type ResearchQualityReport,
} from "./research-quality";
import {
  evaluateInboundTriage,
  formatInboundQualityReport,
  formatInboundResponse,
  formatInboundTriage,
  parseInboundTriage,
  type InboundQualityReport,
  type InboundTriage,
} from "./inbound";
import {
  evaluateIcpEvaluation,
  parseIcpEvaluation,
  type IcpEvaluation,
  type IcpEvidenceSource,
  type IcpProfileSnapshot,
  type IcpQualityReport,
} from "./icp";
import { getAppSettings } from "./settings-data";
import {
  directorArtifactRef,
  directorReportSchema,
  goldenEvalArtifactSchema,
  parseDirectorReportContent,
  type DirectorReport,
} from "./system-artifacts";
import { createAiWatchoutNote, type ExistingLeadNote } from "./note-assistant";
import { buildDirectorWeeklyPacket, summarizeGoldenEval } from "./director";
import { transitionLead } from "./pipeline";
import { parseScorerOutput, type ScorerOutput } from "./scorer";
import {
  executeGoldenEvalFixtures,
  goldenEvalModelInput,
  goldenEvalFixtures,
  normalizeGoldenEvalArtifact,
  type GoldenEvalFixture,
} from "./golden-evals";
import {
  routeTasks,
  taskStatusIsActive,
  type RouterTaskStatus,
  type RouterTaskType,
} from "./task-router";
import type { LeadPipelineState, Qualification } from "./types";

export const KNOWN_JOBS = [
  "triage-inbound",
  "evaluate-icp",
  "research-leads",
  "ingest-hn",
  "scan-gmail",
  "score-leads",
  "cadence-tick",
  "build-briefs",
  "aftercare",
  "daily-digest",
  "weekly-review",
  "golden-eval",
] as const;

export type KnownJob = (typeof KNOWN_JOBS)[number];

export type ScheduledJobResult = {
  itemsProcessed: number;
  summary?: string;
};

type Db = ReturnType<typeof getDb>;

function outputTokenCap(
  mandate: Pick<TaskMandate, "tokenBudget"> | undefined,
  fallback: number,
): number {
  return Math.max(128, Math.min(mandate?.tokenBudget ?? fallback, 4_096));
}

function managerOutputTokenCap(
  mandate: Pick<TaskMandate, "tokenBudget"> | undefined,
  fallback: number,
): number {
  const total = outputTokenCap(mandate, fallback);
  return Math.max(96, Math.min(400, Math.floor(total / 3)));
}

function workerOutputTokenCap(
  mandate: Pick<TaskMandate, "tokenBudget"> | undefined,
  fallback: number,
): number {
  return Math.max(128, outputTokenCap(mandate, fallback) - managerOutputTokenCap(mandate, fallback));
}

type LlmRuntime = {
  model: string;
  provider: LlmProvider;
};

function configuredProvider(value: string | undefined, fallback: LlmProvider): LlmProvider {
  return value === "codex_local" || value === "openai" || value === "openrouter"
    ? value
    : fallback;
}

async function configuredLlmRuntime(tier: "director" | "manager" | "worker"): Promise<LlmRuntime> {
  const snapshot = await getAppSettings();
  const provider = configuredProvider(process.env.LLM_PROVIDER, snapshot.settings.llmProvider);
  return {
    provider,
    model: modelForTier(tier, snapshot.settings.modelChoices, provider),
  };
}

function providerApiKey(provider: LlmProvider): string | undefined {
  return provider === "openai"
    ? process.env.OPENAI_API_KEY
    : provider === "openrouter"
      ? process.env.OPENROUTER_API_KEY
      : undefined;
}

function llmRuntimeInput(runtime: LlmRuntime) {
  return {
    apiKey: providerApiKey(runtime.provider),
    provider: runtime.provider,
  };
}
type JobHandler = (db: Db) => Promise<ScheduledJobResult>;
type NewEventRow = typeof events.$inferInsert;

function weeklyPeriod(now: Date): { start: Date; end: Date } {
  const day = now.getUTCDay();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - ((day + 6) % 7)));
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 6);
  return { start, end };
}

type DirectorModelCall = (packet: unknown, validationError?: string) => Promise<unknown>;

function directorReportInput(content: unknown): DirectorReport {
  return typeof content === "string" ? parseDirectorReportContent(content) : directorReportSchema.parse(content);
}

export async function weeklyReviewJob(
  db: Db,
  { now = new Date(), callDirectorModel }: { now?: Date; callDirectorModel?: DirectorModelCall } = {},
): Promise<ScheduledJobResult> {
  const period = weeklyPeriod(now);
  const artifactKey = directorArtifactRef(period.start, period.end);
  const artifacts = await db
    .select({
      id: systemArtifacts.id,
      kind: systemArtifacts.kind,
      payload: systemArtifacts.payload,
      periodStart: systemArtifacts.periodStart,
      periodEnd: systemArtifacts.periodEnd,
    })
    .from(systemArtifacts);
  if (artifacts.some((row) => row.kind === "director_report" && row.periodStart.getTime() === period.start.getTime() && row.periodEnd.getTime() === period.end.getTime())) return { itemsProcessed: 0, summary: "weekly Director report already exists for this period" };

  const [leadRows, touchRows, eventRows, reviewRows, runRows, taskRows] = await Promise.all([
    db.select({ stage: leads.stage }).from(leads),
    db.select({ leadId: touches.leadId, templateKey: touches.templateKey, sentAt: touches.sentAt }).from(touches),
    db.select({ leadId: events.leadId, type: events.type, occurredAt: events.occurredAt }).from(events),
    db.select({ taskId: reviews.taskId, verdict: reviews.verdict, createdAt: reviews.createdAt }).from(reviews),
    db.select({ costUsd: agentRuns.costUsd, createdAt: agentRuns.createdAt }).from(agentRuns),
    db.select({ id: tasks.id, type: tasks.type, status: tasks.status, mandate: tasks.mandate }).from(tasks),
  ]);
  const periodRows = <T extends { createdAt?: Date; sentAt?: Date; occurredAt?: Date }>(rows: T[]) => rows.filter((row) => (row.createdAt ?? row.sentAt ?? row.occurredAt)! >= period.start && (row.createdAt ?? row.sentAt ?? row.occurredAt)! < new Date(period.end.getTime() + 86400000));
  const weekTouches = periodRows(touchRows);
  const weekEvents = periodRows(eventRows);
  const replyLeadIds = new Set(
    weekEvents.filter((event) => event.type === "reply_detected").map((event) => event.leadId),
  );
  const templateStats = [...new Set(weekTouches.map((touch) => touch.templateKey).filter((key): key is string => Boolean(key)))].map((templateKey) => {
    const templateTouches = weekTouches.filter((touch) => touch.templateKey === templateKey);
    return {
      templateKey,
      sends: templateTouches.length,
      replies: templateTouches.filter((touch) => replyLeadIds.has(touch.leadId)).length,
    };
  });
  const taskTypeById = new Map(taskRows.map((task) => [task.id, task.type]));
  const reviewFailures = [...periodRows(reviewRows)
    .filter((review) => review.verdict !== "pass")
    .reduce((groups, review) => {
      const taskType = taskTypeById.get(review.taskId) ?? "unknown";
      const key = `${taskType}:${review.verdict}`;
      const existing = groups.get(key) ?? { taskType, reason: review.verdict, count: 0 };
      existing.count += 1;
      groups.set(key, existing);
      return groups;
    }, new Map<string, { taskType: string; reason: string; count: number }>()).values()];
  const goldenArtifacts = artifacts
    .filter((artifact) => artifact.kind === "golden_eval")
    .map((artifact) => ({ artifact, parsed: goldenEvalArtifactSchema.safeParse(artifact.payload) }))
    .filter((entry): entry is { artifact: typeof artifacts[number]; parsed: { success: true; data: ReturnType<typeof goldenEvalArtifactSchema.parse> } } => entry.parsed.success)
    .sort((left, right) => left.artifact.periodEnd.getTime() - right.artifact.periodEnd.getTime());
  const latestGolden = goldenArtifacts.at(-1)?.parsed.data;
  const priorGolden = goldenArtifacts.at(-2)?.parsed.data;
  const goldenEval = summarizeGoldenEval({
    baselinePassRate: priorGolden?.passRate ?? latestGolden?.passRate ?? 0,
    results: latestGolden?.results ?? [],
  });
  const packet = buildDirectorWeeklyPacket({
    weekStart: period.start.toISOString().slice(0, 10),
    weekEnd: period.end.toISOString().slice(0, 10),
    funnel: {
      prospects: leadRows.filter((lead) => lead.stage === "prospect").length,
      qualified: leadRows.filter((lead) => lead.stage === "qualified").length,
      inSequence: leadRows.filter((lead) => lead.stage === "in_sequence").length,
      replied: leadRows.filter((lead) => lead.stage === "replied").length,
      meetingBooked: leadRows.filter((lead) => lead.stage === "meeting_booked").length,
    },
    templateStats,
    reviewFailures,
    spendUsd: periodRows(runRows).reduce((sum, run) => sum + Number(run.costUsd), 0),
    goldenEval,
  });
  const existingTask = taskRows.find((row) => row.mandate?.inputRefs?.includes(artifactKey));
  if (existingTask && existingTask.status !== "queued") return { itemsProcessed: 0, summary: `weekly Director task already ${existingTask.status}` };
  const weeklyMandate: TaskMandate = {
    objective: "Produce the Director weekly report",
    inputRefs: [artifactKey],
    outputSchemaId: "director-report.v1",
    rubricId: "director-report.rubric.v1",
    tokenBudget: 2500,
  };
  const task = existingTask ? [{ id: existingTask.id }] : await db.insert(tasks).values({ type: "weekly_review", status: "queued", assignedTier: "director", priority: 50, mandate: weeklyMandate }).returning({ id: tasks.id });
  const taskId = task[0]?.id;
  if (!taskId) throw new Error("weekly Director task was not created");
  if (!(await claimTask({ db, status: "queued", taskId, updatedAt: now }))) return { itemsProcessed: 0, summary: "weekly Director task was claimed by another worker" };
  const call = callDirectorModel ?? (async (input: unknown, validationError?: string) => {
    const runtime = await configuredLlmRuntime("director");
    return (await callLlmWithUsage({ ...llmRuntimeInput(runtime), model: runtime.model, job: "weekly-review", tier: "director", maxOutputTokens: outputTokenCap(existingTask?.mandate ?? weeklyMandate, 2500), messages: [{ role: "system", content: await loadPrompt("director-report.md") }, { role: "user", content: JSON.stringify({ packet: input, validationError }) }], recordRun: (record) => recordAgentRun(db, record, { leadId: null, taskId }) })).content;
  });
  let report: DirectorReport;
  try {
    report = directorReportInput(await call(packet));
    await runInTransaction(db, async (tx) => {
      const artifact = await tx.insert(systemArtifacts).values({ kind: "director_report", periodStart: period.start, periodEnd: period.end, payload: report, taskId }).returning({ id: systemArtifacts.id });
      await tx.update(tasks).set({ status: "resolved", outputRef: artifact[0]?.id ?? artifactKey, updatedAt: now }).where(eq(tasks.id, taskId));
      await tx.insert(reviews).values({ taskId, reviewerTier: "manager", verdict: "pass", rubricScores: { schema: { pass: true, reason: "Director report validated" } } });
    });
  } catch (error) {
    try { report = directorReportInput(await call(packet, error instanceof Error ? error.message : "schema validation failed")); }
    catch (finalError) {
      const message = finalError instanceof Error ? finalError.message : "Director report failed";
      const runtime = await configuredLlmRuntime("director");
      const missingCredential = !callDirectorModel && runtime.provider !== "codex_local" && !providerApiKey(runtime.provider);
      await runInTransaction(db, async (tx) => {
        if (missingCredential) await tx.insert(agentRuns).values({
          job: "weekly-review",
          taskId,
          leadId: null,
          tier: "director",
          model: runtime.model,
          provider: runtime.provider,
          promptTokens: 0,
          completionTokens: 0,
          promptChars: 0,
          maxOutputTokens: 0,
          usageSource: "unavailable",
          costSource: "unavailable",
          costUsd: "0",
          latencyMs: 0,
          status: "failed",
          error: message,
        });
        await tx.update(tasks).set({ status: missingCredential ? "human_flagged" : "failed", outputRef: message.slice(0, 250), updatedAt: now }).where(eq(tasks.id, taskId));
        await tx.insert(reviews).values({ taskId, reviewerTier: "human", verdict: "escalate", rubricScores: { execution: { pass: false, reason: message } } });
      });
      return { itemsProcessed: 1, summary: `weekly Director task ${missingCredential ? "flagged for human review" : "failed"}` };
    }
    await runInTransaction(db, async (tx) => {
      const artifact = await tx.insert(systemArtifacts).values({ kind: "director_report", periodStart: period.start, periodEnd: period.end, payload: report, taskId }).returning({ id: systemArtifacts.id });
      await tx.update(tasks).set({ status: "resolved", outputRef: artifact[0]?.id ?? artifactKey, updatedAt: now }).where(eq(tasks.id, taskId));
      await tx.insert(reviews).values({ taskId, reviewerTier: "manager", verdict: "pass", rubricScores: { schema: { pass: true, reason: "Director report validated after retry" } } });
    });
  }
  return { itemsProcessed: 1, summary: `weekly Director report stored for ${artifactKey}` };
}

export async function ingestHnLeads(
  db: Db,
  {
    fetcher = fetch,
    storyId,
  }: {
    fetcher?: typeof fetch;
    storyId?: number | string;
  } = {},
): Promise<ScheduledJobResult> {
  const candidates = await fetchHnWhoIsHiringLeadCandidates({
    fetcher,
    storyId,
  });
  const { itemsProcessed } = await upsertLeadCandidates(
    db,
    candidates.map(({ rawSourceText, ...candidate }) => ({
      ...candidate,
      compNote: `HN source evidence: ${rawSourceText}`,
    })),
  );

  return {
    itemsProcessed,
    summary: `parsed ${candidates.length} HN candidate${
      candidates.length === 1 ? "" : "s"
    }; inserted ${itemsProcessed} new lead${itemsProcessed === 1 ? "" : "s"}`,
  };
}

function gmailCredentials(env: Partial<NodeJS.ProcessEnv>) {
  const {
    GOOGLE_CLIENT_ID: clientId,
    GOOGLE_CLIENT_SECRET: clientSecret,
    GMAIL_REFRESH_TOKEN_ENCRYPTION_KEY: encryptionKey,
    GMAIL_REFRESH_TOKEN_ENCRYPTED: encryptedRefreshToken,
  } = env;

  if (!clientId || !clientSecret || !encryptionKey || !encryptedRefreshToken) {
    return null;
  }

  return {
    clientId,
    clientSecret,
    refreshToken: decryptGmailRefreshToken(encryptedRefreshToken, encryptionKey),
  };
}

function locationTypeFromText(
  location: string,
): IngestLeadCandidate["locationType"] {
  if (/\bphoenix\b|\baz\b/i.test(location)) {
    return "phoenix";
  }

  if (/\bhybrid\b/i.test(location)) {
    return "hybrid";
  }

  if (/\bremote\b|\banywhere\b/i.test(location)) {
    return "remote";
  }

  return "other";
}

function configuredAlertQuery(alertSenders: readonly string[] | undefined): string {
  const senders = (alertSenders ?? []).map((sender) => sender.trim()).filter(Boolean);
  return senders.length > 0
    ? `from:(${senders.join(" OR ")})`
    : "from:(linkedin.com OR indeed.com OR wellfound.com)";
}

function configuredReplyQueries(replySearchQueries: readonly string[] | undefined): string[] {
  const queries = (replySearchQueries ?? []).map((query) => query.trim()).filter(Boolean);
  return queries.length > 0 ? queries : ["in:inbox newer_than:2d"];
}

function messageIdFromMetadata(metadata: Record<string, unknown> | null): string | null {
  return typeof metadata?.messageId === "string" ? metadata.messageId : null;
}

function threadIdFromMetadata(metadata: Record<string, unknown> | null): string | null {
  return typeof metadata?.threadId === "string" ? metadata.threadId : null;
}

const unknownQualification: Qualification = {
  pain: { value: false, note: "not evaluated" },
  buyer: { value: false, note: "not evaluated" },
  fit: { value: false, note: "not evaluated" },
  timing: { value: false, note: "not evaluated" },
};

function pipelineStateFromLead(lead: {
  leadId: string;
  stage: LeadPipelineState["stage"];
  score: number | null;
  qualification: Qualification | null;
  sequenceStep: number;
  reviveCount: number;
  nextTouchDate: Date | null;
  reviveAt: Date | null;
}): LeadPipelineState {
  return {
    id: lead.leadId,
    stage: lead.stage,
    score: lead.score,
    qualification: lead.qualification ?? unknownQualification,
    sequenceStep: lead.sequenceStep,
    reviveCount: lead.reviveCount,
    nextTouchDate: dateOnly(lead.nextTouchDate),
    reviveAt: dateOnly(lead.reviveAt),
  };
}

export async function scanGmailInbox(
  db: Db,
  {
    env = process.env,
    fetcher = fetch,
    now = new Date(),
  }: {
    env?: Partial<NodeJS.ProcessEnv>;
    fetcher?: typeof fetch;
    now?: Date;
  } = {},
): Promise<ScheduledJobResult> {
  const credentials = gmailCredentials(env);

  if (!credentials) {
    return {
      itemsProcessed: 0,
      summary: "gmail credentials not configured",
    };
  }

  const { accessToken } = await refreshGmailAccessToken({
    ...credentials,
    fetcher,
  });
  const settingsRows = await db
    .select({ gmailLabelFilters: settings.gmailLabelFilters })
    .from(settings);
  const gmailLabelFilters = settingsRows[0]?.gmailLabelFilters;
  const queries = buildGmailPollingQueries({
    alertQuery:
      env.GMAIL_ALERT_QUERY ?? configuredAlertQuery(gmailLabelFilters?.alertSenders),
  });
  const [alertMessageIds, replyMessageIdBatches] = await Promise.all([
    listGmailMessageIds({
      accessToken,
      fetcher,
      query: queries.alerts,
    }),
    Promise.all(
      configuredReplyQueries(gmailLabelFilters?.replySearchQueries).map((query) =>
        listGmailMessageIds({ accessToken, fetcher, query }),
      ),
    ),
  ]);
  const replyMessageIds = [
    ...new Map(replyMessageIdBatches.flat().map((message) => [message.id, message])).values(),
  ];

  const alertCandidates: IngestLeadCandidate[] = [];
  for (const message of alertMessageIds) {
    const envelope = await getGmailMessageEnvelope({
      accessToken,
      fetcher,
      messageId: message.id,
    });
    const body = await getGmailMessageText({
      accessToken,
      fetcher,
      messageId: message.id,
    });
    const parsed = parseJobAlertEmail({
      body,
      from: envelope.from,
      messageId: message.id,
      subject: envelope.subject,
    });

    alertCandidates.push({
      company: parsed.company,
      roleTitle: parsed.roleTitle,
      source: "email_alert",
      sourceRef: parsed.sourceRef,
      sourceUrl: parsed.url,
      officialApplyUrl: parsed.url,
      locationType: locationTypeFromText(parsed.location),
    });
  }

  const { itemsProcessed: insertedAlerts } = await upsertLeadCandidates(
    db,
    alertCandidates,
  );
  const [leadRows, touchRows, eventRows] = await Promise.all([
    db
      .select({
        leadId: leads.id,
        stage: leads.stage,
        score: leads.score,
        qualification: leads.qualification,
        sequenceStep: leads.sequenceStep,
        reviveCount: leads.reviveCount,
        nextTouchDate: leads.nextTouchDate,
        reviveAt: leads.reviveAt,
        contactEmail: leads.contactEmail,
      })
      .from(leads),
    db
      .select({
        leadId: touches.leadId,
        subject: touches.subject,
      })
      .from(touches),
    db
      .select({
        leadId: events.leadId,
        metadata: events.metadata,
      })
      .from(events),
  ]);
  const processedMessageIds = new Set(
    eventRows
      .map((event) => messageIdFromMetadata(event.metadata))
      .filter((messageId): messageId is string => messageId !== null),
  );
  const leadById = new Map(leadRows.map((lead) => [lead.leadId, lead]));
  const replyTargets = [
    ...leadRows.map((lead) => ({
      leadId: lead.leadId,
      contactEmail: lead.contactEmail,
    })),
    ...touchRows.map((touch) => ({
      leadId: touch.leadId,
      subject: touch.subject,
    })),
    ...eventRows
      .map((event) => ({
        leadId: event.leadId,
        threadId: threadIdFromMetadata(event.metadata),
      }))
      .filter((target) => target.threadId !== null),
  ];
  let repliesDetected = 0;

  for (const message of replyMessageIds) {
    if (processedMessageIds.has(message.id)) {
      continue;
    }

    const envelope = await getGmailMessageEnvelope({
      accessToken,
      fetcher,
      messageId: message.id,
    });
    const target = detectReplyTarget(envelope, replyTargets);

    if (!target) {
      continue;
    }

    const lead = leadById.get(target.leadId);
    const eventValues: NewEventRow[] = [
      {
        leadId: target.leadId,
        type: "reply_detected" as const,
        metadata: {
          messageId: message.id,
          threadId: envelope.threadId,
          from: extractEmailAddress(envelope.from),
          reason: target.reason,
        },
        occurredAt: now,
      },
    ];

    if (lead?.stage === "in_sequence") {
      const transition = transitionLead(pipelineStateFromLead(lead), {
        type: "reply_detected",
        at: now.toISOString(),
      });
      eventValues.push({
        leadId: transition.event.leadId,
        type: transition.event.type,
        metadata: transition.event.metadata,
        occurredAt: new Date(transition.event.occurredAt),
      });
      await db
        .update(leads)
        .set({
          stage: transition.lead.stage,
          stageChangedAt: now,
          updatedAt: now,
        })
        .where(eq(leads.id, target.leadId));
    }

    await db.insert(events).values(eventValues);
    repliesDetected += 1;
  }

  return {
    itemsProcessed: insertedAlerts + repliesDetected,
    summary: `inserted ${insertedAlerts} alert lead${
      insertedAlerts === 1 ? "" : "s"
    }; detected ${repliesDetected} repl${repliesDetected === 1 ? "y" : "ies"}`,
  };
}

function dateOnly(value: Date | null): string | null {
  return value?.toISOString().slice(0, 10) ?? null;
}

function dateFromDateOnly(value: string | null): Date | null {
  return value ? new Date(`${value}T00:00:00.000Z`) : null;
}

async function enqueueRoutedTasks({
  allowedTypes,
  db,
  limit,
  now = new Date(),
}: {
  allowedTypes: readonly RouterTaskType[];
  db: Db;
  limit?: number;
  now?: Date;
}): Promise<ScheduledJobResult> {
  const today = now.toISOString().slice(0, 10);
  const relationshipMilestoneRowsPromise = allowedTypes.includes("aftercare")
    ? db.select({ leadId: relationshipMilestones.leadId }).from(relationshipMilestones)
    : Promise.resolve([]);
  const [leadRows, taskRows, briefRows, noteRows, relationshipMilestoneRows, agentRunRows] = await Promise.all([
    db
      .select({
        id: leads.id,
        stage: leads.stage,
        score: leads.score,
        nextTouchDate: leads.nextTouchDate,
        sequenceStep: leads.sequenceStep,
        reviveAt: leads.reviveAt,
      })
      .from(leads),
    db
      .select({
        leadId: tasks.leadId,
        type: tasks.type,
        status: tasks.status,
      })
      .from(tasks),
    db.select({ leadId: briefs.leadId }).from(briefs),
    db
      .select({
        leadId: notes.leadId,
        author: notes.author,
        kind: notes.kind,
      })
      .from(notes),
    relationshipMilestoneRowsPromise,
    db
      .select({
        costUsd: agentRuns.costUsd,
        createdAt: agentRuns.createdAt,
      })
      .from(agentRuns),
  ]);

  const briefLeadIds = new Set(briefRows.map((brief) => brief.leadId));
  const aiWatchoutLeadIds = new Set(
    noteRows
      .filter((note) => note.author === "agent" && note.kind === "ai_watchout")
      .map((note) => note.leadId),
  );
  const companyResearchLeadIds = new Set(
    noteRows
      .filter((note) => note.author === "agent" && note.kind === "company_research")
      .map((note) => note.leadId),
  );
  const relationshipPlanLeadIds = new Set(relationshipMilestoneRows.map((milestone) => milestone.leadId));
  const monthlyBudgetExceeded = isMonthlyBudgetExceeded({
    budgetUsd: monthlyBudgetLimitUsd({
      LLM_MONTHLY_BUDGET_USD: process.env.LLM_MONTHLY_BUDGET_USD,
    }),
    now,
    runs: agentRunRows,
  });
  const routed = routeTasks({
    today,
    monthlyBudgetExceeded,
    allowedTypes,
    existingTasks: taskRows,
    leads: leadRows.map((lead) => ({
      id: lead.id,
      stage: lead.stage,
      score: lead.score,
      nextTouchDate: dateOnly(lead.nextTouchDate),
      sequenceStep: lead.sequenceStep,
      reviveAt: dateOnly(lead.reviveAt),
      hasBrief: briefLeadIds.has(lead.id),
      hasRelationshipPlan: relationshipPlanLeadIds.has(lead.id),
      hasAiWatchoutNote: aiWatchoutLeadIds.has(lead.id),
      hasCompanyResearch: companyResearchLeadIds.has(lead.id),
    })),
  });

  const limitedRouted = limit === undefined ? routed : routed.slice(0, Math.max(0, limit));

  if (limitedRouted.length > 0) {
    await db.insert(tasks).values(
      limitedRouted.map((task) => ({
        leadId: task.leadId,
        type: task.type,
        status: task.status,
        mandate: task.mandate,
        priority: task.priority,
        assignedTier: task.assignedTier,
      })),
    );
  }

  return {
    itemsProcessed: limitedRouted.length,
    summary:
      limitedRouted.length === 0
        ? "no eligible tasks"
        : `queued ${limitedRouted.length} task${limitedRouted.length === 1 ? "" : "s"}`,
  };
}

async function enqueueSystemTask({
  assignedTier,
  db,
  objective,
  outputSchemaId,
  priority,
  rubricId,
  tokenBudget,
  type,
  now = new Date(),
}: {
  assignedTier: "director" | "manager" | "worker";
  db: Db;
  objective: string;
  outputSchemaId: string;
  priority: number;
  rubricId: string;
  tokenBudget: number;
  type: "golden_eval" | "weekly_review";
  now?: Date;
}): Promise<ScheduledJobResult> {
  const taskRows = await db
    .select({
      leadId: tasks.leadId,
      type: tasks.type,
      status: tasks.status,
      outputRef: tasks.outputRef,
    })
    .from(tasks);
  const hasActiveSystemTask = taskRows.some(
    (task) =>
      task.leadId === null &&
      task.type === type &&
      taskStatusIsActive(task.status as RouterTaskStatus),
  );

  if (hasActiveSystemTask) {
    return {
      itemsProcessed: 0,
      summary: `active ${type} task already queued`,
    };
  }

  const dailyOutputRef = type === "golden_eval" ? `golden-eval:${phoenixDate(now)}` : null;
  if (dailyOutputRef && taskRows.some((task) => task.leadId === null && task.type === type && task.outputRef === dailyOutputRef)) {
    return { itemsProcessed: 0, summary: `${type} already completed for ${phoenixDate(now)}` };
  }

  await db.insert(tasks).values([
    {
      leadId: null,
      type,
      status: "queued",
      assignedTier,
      priority,
      mandate: {
        objective,
        inputRefs: [],
        outputSchemaId,
        rubricId,
        tokenBudget,
      },
    },
  ]);

  return {
    itemsProcessed: 1,
    summary: `queued ${type}`,
  };
}

async function processSystemTask(db: Db, type: "weekly_review" | "golden_eval", now = new Date()): Promise<ScheduledJobResult> {
  const rows = await db.select({ id: tasks.id, mandate: tasks.mandate, type: tasks.type, status: tasks.status }).from(tasks);
  const systemTask = rows.find((row) => row.type === type && (row.status === "queued" || row.status === "rework"));
  if (!systemTask?.id) return { itemsProcessed: 0, summary: `no queued ${type} task` };
  if (!(await claimTask({
    db,
    status: systemTask.status as "queued" | "rework",
    taskId: systemTask.id,
    updatedAt: now,
  }))) {
    return { itemsProcessed: 0, summary: `${type} task was claimed by another worker` };
  }

  const outputRef = type === "golden_eval"
    ? `golden-eval:${phoenixDate(now)}`
    : `director-report:${phoenixDate(now)}`;
  const goldenManagerCap = managerOutputTokenCap(systemTask.mandate, 1800);
  const goldenWorkerCount = goldenEvalFixtures.filter(
    (fixture) => fixture.agent !== "parser",
  ).length;
  const goldenWorkerCap = Math.max(
    96,
    Math.floor((outputTokenCap(systemTask.mandate, 1800) - goldenManagerCap) / goldenWorkerCount),
  );
  const workerRuntime = await configuredLlmRuntime("worker");
  const managerRuntime = await configuredLlmRuntime("manager");
  const result = type === "golden_eval"
    ? await executeGoldenEvalFixtures(goldenEvalFixtures, async (fixture) => {
        if (await monthlyBriefBudgetExceeded(db, now)) {
          return { error: "monthly LLM budget reached before fixture execution" };
        }

        if (fixture.agent === "parser") {
          return { output: await normalizeGoldenEvalArtifact(fixture, null) };
        }

        try {
          const modelResult = await callLlmWithUsage({
            ...llmRuntimeInput(workerRuntime),
            model: workerRuntime.model,
            job: `golden-eval:${fixture.agent}`,
            tier: "worker",
            maxOutputTokens: goldenWorkerCap,
            messages: [
              { role: "system", content: await goldenEvalPrompt(fixture.agent) },
              { role: "user", content: JSON.stringify(goldenEvalModelInput(fixture)) },
            ],
            recordRun: (record) => recordAgentRun(db, record, { leadId: null, taskId: systemTask.id }),
          });
          return { output: parseJsonModelContent(modelResult.content) };
        } catch (error) {
          if (error instanceof Error && error.message.includes("_API_KEY is required")) {
            await recordAgentRun(db, {
              job: `golden-eval:${fixture.agent}`,
              model: workerRuntime.model,
              tier: "worker",
              provider: workerRuntime.provider,
              promptTokens: 0,
              completionTokens: 0,
              promptChars: 0,
              maxOutputTokens: goldenWorkerCap,
              usageSource: "unavailable",
              costSource: "unavailable",
              costUsd: 0,
              latencyMs: 0,
              status: "failed",
              error: error.message,
            }, { leadId: null, taskId: systemTask.id });
          }
          return { error: error instanceof Error ? error.message : "worker execution failed" };
        }
      })
    : null;
  if (type !== "golden_eval" || !result) {
    return { itemsProcessed: 0, summary: "weekly review is handled by weeklyReviewJob" };
  }

  const artifactInput = {
    passRate: result.passRate,
    passed: result.passed,
    results: result.results,
    total: result.total,
  };
  let managerReview: ManagerReview;
  try {
    const managerResult = await callLlmWithUsage({
      ...llmRuntimeInput(managerRuntime),
      model: managerRuntime.model,
      job: "golden-eval-manager",
      tier: "manager",
      maxOutputTokens: goldenManagerCap,
      messages: [
        { role: "system", content: await loadPrompt("manager-reviewer.md") },
        { role: "user", content: JSON.stringify({ artifact: artifactInput, rubric: await loadPrompt("rubrics/golden-eval.md"), taskType: "golden_eval" }) },
      ],
      recordRun: (record) => recordAgentRun(db, record, { leadId: null, taskId: systemTask.id }),
    });
    managerReview = parseManagerReviewModelOutput(managerResult.content);
  } catch (error) {
    const message = error instanceof Error ? error.message : "golden Manager review failed";
    await db.update(tasks).set({ status: "human_flagged", outputRef: message.slice(0, 250), updatedAt: now }).where(eq(tasks.id, systemTask.id));
    await db.insert(reviews).values({ taskId: systemTask.id, reviewerTier: "human", verdict: "escalate", rubricScores: { execution: { pass: false, reason: message } } });
    return { itemsProcessed: 1, summary: `golden_eval human_flagged (${outputRef})` };
  }
  const status = managerReview.verdict === "pass" ? "resolved" : "human_flagged";
  const artifact = goldenEvalArtifactSchema.parse({
    ...artifactInput,
    managerVerdict: managerReview.verdict,
  });
  await runInTransaction(db, async (tx) => {
    await tx.insert(systemArtifacts).values({ kind: "golden_eval", periodStart: new Date(`${phoenixDate(now)}T00:00:00.000Z`), periodEnd: new Date(`${phoenixDate(now)}T00:00:00.000Z`), payload: artifact, taskId: systemTask.id });
    await tx.update(tasks).set({ status, outputRef, updatedAt: now }).where(eq(tasks.id, systemTask.id));
    await tx.insert(reviews).values({ taskId: systemTask.id, reviewerTier: "manager", verdict: managerReview.verdict, rubricScores: managerReview.rubric_scores, fixInstructions: managerReview.fix_instructions });
  });
  return { itemsProcessed: 1, summary: `golden_eval ${status} (${outputRef})` };
}

async function goldenEvalPrompt(agent: GoldenEvalFixture["agent"]): Promise<string> {
  const prompt = agent === "brief-builder" ? "brief-builder.md"
    : agent === "watchout-note" ? "note-assistant.md"
    : agent === "drafter" ? "drafter.md"
    : "scorer.md";
  const basePrompt = await loadPrompt(prompt);
  return agent === "drafter"
    ? `${basePrompt}\n\n${await loadPrompt("positioning.md")}`
    : basePrompt;
}

type QueuedBriefTaskRow = {
  id: string;
  leadId: string | null;
  mandate: TaskMandate;
  type: string;
  status: string;
};

type BriefJobLeadRow = BriefResearchLeadInput;

type ExistingBriefRow = {
  leadId: string;
  bodyMd: string;
  sources: string[];
  generatedAt: Date;
};

type WatchoutModelInput = {
  brief: ExistingBriefRow;
  existingNotes: readonly ExistingLeadNote[];
  lead: BriefJobLeadRow;
};

type WatchoutModelResult =
  | {
      body: string;
    }
  | {
      reason?: string;
      skip: true;
    };

type BuildBriefsJobDeps = {
  buildResearchPacket?: typeof buildBriefResearchPacket;
  callBriefModel?: (packet: BriefResearchPacket) => Promise<unknown>;
  callWatchoutModel?: (input: WatchoutModelInput) => Promise<unknown>;
  fetcher?: typeof fetch;
  maxTasks?: number;
  now?: Date;
};

function promptPath(name: string): string {
  return join(process.cwd(), "prompts", name);
}

async function loadPrompt(name: string): Promise<string> {
  return readFile(promptPath(name), "utf8");
}

function parseJsonModelContent(content: string): unknown {
  try {
    return JSON.parse(content);
  } catch {
    throw new Error("LLM response was not valid JSON");
  }
}

function normalizeWatchoutModelOutput(output: unknown): WatchoutModelResult {
  if (typeof output === "string") {
    const trimmed = output.trim();

    if (trimmed.startsWith("{")) {
      return normalizeWatchoutModelOutput(parseJsonModelContent(trimmed));
    }

    return { body: output };
  }

  if (typeof output !== "object" || output === null) {
    throw new Error("watchout note response must be an object or markdown body");
  }

  const record = output as Record<string, unknown>;

  if (record.skip === true) {
    return {
      skip: true,
      reason: typeof record.reason === "string" ? record.reason : undefined,
    };
  }

  if (typeof record.body === "string" && record.body.trim()) {
    return { body: record.body };
  }

  throw new Error("watchout note response must include body or skip");
}

async function recordAgentRun(
  db: Db,
  record: AgentRunRecord,
  {
    leadId,
    taskId,
  }: {
    leadId: string | null;
    taskId: string | null;
  },
): Promise<void> {
  await db.insert(agentRuns).values({
    job: record.job,
    taskId,
    leadId,
    tier: record.tier,
    model: record.model,
    provider: record.provider,
    promptTokens: record.promptTokens,
    completionTokens: record.completionTokens,
    promptChars: record.promptChars,
    maxOutputTokens: record.maxOutputTokens,
    usageSource: record.usageSource,
    costSource: record.costSource,
    costUsd: record.costUsd.toFixed(6),
    latencyMs: record.latencyMs,
    status: record.status,
    error: record.error,
  });
}

async function defaultCallBriefModel({
  db,
  fetcher,
  packet,
  maxOutputTokens,
  taskId,
}: {
  db: Db;
  fetcher?: typeof fetch;
  packet: BriefResearchPacket;
  maxOutputTokens: number;
  taskId: string;
}): Promise<unknown> {
  const runtime = await configuredLlmRuntime("worker");
  const result = await callLlmWithUsage({
    ...llmRuntimeInput(runtime),
    model: runtime.model,
    job: "brief-builder",
    tier: "worker",
    maxOutputTokens,
    messages: [
      {
        role: "system",
        content: await loadPrompt("brief-builder.md"),
      },
      {
        role: "user",
        content: JSON.stringify(packet),
      },
    ],
    fetcher,
    recordRun: (record) =>
      recordAgentRun(db, record, {
        leadId: packet.lead.id,
        taskId,
      }),
  });

  return parseJsonModelContent(result.content);
}

async function defaultCallWatchoutModel({
  brief,
  db,
  existingNotes,
  fetcher,
  lead,
  maxOutputTokens,
  taskId,
}: {
  brief: ExistingBriefRow;
  db: Db;
  existingNotes: readonly ExistingLeadNote[];
  fetcher?: typeof fetch;
  lead: BriefJobLeadRow;
  maxOutputTokens: number;
  taskId: string;
}): Promise<unknown> {
  const runtime = await configuredLlmRuntime("worker");
  const result = await callLlmWithUsage({
    ...llmRuntimeInput(runtime),
    model: runtime.model,
    job: "watchout-note",
    tier: "worker",
    maxOutputTokens,
    messages: [
      {
        role: "system",
        content: await loadPrompt("note-assistant.md"),
      },
      {
        role: "user",
        content: JSON.stringify({ brief, existingNotes, lead }),
      },
    ],
    fetcher,
    recordRun: (record) =>
      recordAgentRun(db, record, {
        leadId: lead.id,
        taskId,
      }),
  });

  return parseJsonModelContent(result.content);
}

async function monthlyBriefBudgetExceeded(db: Db, now: Date): Promise<boolean> {
  const agentRunRows = await db
    .select({
      costUsd: agentRuns.costUsd,
      createdAt: agentRuns.createdAt,
    })
    .from(agentRuns);

  return isMonthlyBudgetExceeded({
    budgetUsd: monthlyBudgetLimitUsd({
      LLM_MONTHLY_BUDGET_USD: process.env.LLM_MONTHLY_BUDGET_USD,
    }),
    now,
    runs: agentRunRows,
  });
}

async function updateTask({
  db,
  outputRef,
  reworkCount,
  status,
  taskId,
  updatedAt,
}: {
  db: Db;
  outputRef?: string;
  reworkCount?: number;
  status: RouterTaskStatus;
  taskId: string;
  updatedAt: Date;
}): Promise<void> {
  await db
    .update(tasks)
    .set({
      status,
      outputRef,
      ...(reworkCount === undefined ? {} : { reworkCount }),
      updatedAt,
    })
    .where(eq(tasks.id, taskId));
}

function errorOutputRef(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 250) : "unknown error";
}

type TransactionCapableDb = {
  transaction?: <T>(work: (tx: Db) => Promise<T>) => Promise<T>;
};

async function runInTransaction<T>(
  db: Db,
  work: (tx: Db) => Promise<T>,
): Promise<T> {
  const transactionDb = db as unknown as TransactionCapableDb;

  return transactionDb.transaction ? transactionDb.transaction(work) : work(db);
}

async function claimTask({
  db,
  status,
  taskId,
  updatedAt,
}: {
  db: Db;
  status: "queued" | "rework";
  taskId: string;
  updatedAt: Date;
}): Promise<boolean> {
  const claim = db
    .update(tasks)
    .set({
      status: "assigned",
      updatedAt,
    })
    .where(and(eq(tasks.id, taskId), eq(tasks.status, status)));

  if ("returning" in claim && typeof claim.returning === "function") {
    const rows = await claim.returning({ id: tasks.id });
    return rows.length === 1;
  }

  await claim;
  return true;
}

type QueuedScoreTaskRow = {
  id: string;
  leadId: string | null;
  mandate: TaskMandate;
  reworkCount: number;
  type: string;
  status: string;
};

type ScoreJobLeadRow = {
  companyResearch: string | null;
  id: string;
  company: string;
  companyDomain: string | null;
  contactName: string | null;
  contactRole: string | null;
  contactEmail: string | null;
  contactXHandle: string | null;
  contactLinkedinUrl: string | null;
  roleTitle: string;
  roleTrack: "swe" | "fde" | "sales_eng" | "other";
  locationType: "remote" | "phoenix" | "hybrid" | "other";
  source: string;
  sourceRef: string;
  sourceUrl: string;
  stage: LeadPipelineState["stage"];
  score: number | null;
  qualification: Qualification | null;
  sequenceStep: number;
  reviveCount: number;
  nextTouchDate: Date | null;
  reviveAt: Date | null;
  compNote: string | null;
};

type ManagerReviewTaskType = "aftercare" | "draft" | "icp_evaluate" | "inbound_triage" | "research" | "score";

type ManagerReviewInput = {
  artifact: unknown;
  deterministicQuality?: AftercareQualityReport | IcpQualityReport | InboundQualityReport | ResearchQualityReport;
  lead: { id: string };
  reworkCount: number;
  rubricId: string;
  sourcePacket?: BriefResearchPacket["sources"];
  taskType: ManagerReviewTaskType;
};

type ManagerReviewDeps = {
  callManagerReview?: (
    input: ManagerReviewInput,
    validationError?: string,
  ) => Promise<unknown>;
  fetcher?: typeof fetch;
};

type ScoreLeadsJobDeps = ManagerReviewDeps & {
  callScorerModel?: (
    lead: ScoreJobLeadRow,
    feedback?: string,
  ) => Promise<unknown>;
  maxTasks?: number;
  now?: Date;
};

function scorePipelineState(
  lead: ScoreJobLeadRow,
  scored: ScorerOutput,
): LeadPipelineState {
  return pipelineStateFromLead({
    leadId: lead.id,
    stage: lead.stage,
    score: scored.score,
    qualification: scored.qualification,
    sequenceStep: lead.sequenceStep,
    reviveCount: lead.reviveCount,
    nextTouchDate: lead.nextTouchDate,
    reviveAt: lead.reviveAt,
  });
}

function parseScorerModelOutput(output: unknown): ScorerOutput {
  return parseScorerOutput(
    typeof output === "string" ? parseJsonModelContent(output) : output,
  );
}

async function defaultCallScorerModel({
  db,
  fetcher,
  lead,
  taskId,
  feedback,
  maxOutputTokens,
}: {
  db: Db;
  fetcher?: typeof fetch;
  lead: ScoreJobLeadRow;
  taskId: string;
  feedback?: string;
  maxOutputTokens: number;
}): Promise<unknown> {
  const runtime = await configuredLlmRuntime("worker");
  const result = await callLlmWithUsage({
    ...llmRuntimeInput(runtime),
    model: runtime.model,
    job: "scorer",
    tier: "worker",
    maxOutputTokens,
    messages: [
      {
        role: "system",
        content: await loadPrompt("scorer.md"),
      },
      {
        role: "user",
        content: JSON.stringify({
          lead,
          feedback,
        }),
      },
    ],
    fetcher,
    recordRun: (record) =>
      recordAgentRun(db, record, {
        leadId: lead.id,
        taskId,
      }),
  });

  return result.content;
}

async function callScorerWithValidationRetry({
  db,
  deps,
  feedback,
  lead,
  maxOutputTokens,
  taskId,
}: {
  db: Db;
  deps: ScoreLeadsJobDeps;
  feedback?: string;
  lead: ScoreJobLeadRow;
  maxOutputTokens: number;
  taskId: string;
}): Promise<ScorerOutput> {
  const callScorerModel =
    deps.callScorerModel ??
    ((modelLead: ScoreJobLeadRow, modelFeedback?: string) =>
      defaultCallScorerModel({
        db,
        fetcher: deps.fetcher,
        lead: modelLead,
        maxOutputTokens,
        taskId,
        feedback: modelFeedback,
      }));
  const initialOutput = await callScorerModel(lead, feedback);

  try {
    return parseScorerModelOutput(initialOutput);
  } catch (validationError) {
    const retryOutput = await callScorerModel(
      lead,
      [feedback, errorOutputRef(validationError)].filter(Boolean).join("\n\n"),
    );
    return parseScorerModelOutput(retryOutput);
  }
}

function parseManagerReviewModelOutput(output: unknown): ManagerReview {
  return parseManagerReview(
    typeof output === "string" ? parseJsonModelContent(output) : output,
  );
}

function managerRubricPromptPath(taskType: ManagerReviewTaskType): string {
  if (taskType === "aftercare") return "rubrics/aftercare.md";
  if (taskType === "score") return "rubrics/score.md";
  if (taskType === "research") return "rubrics/research.md";
  if (taskType === "inbound_triage") return "rubrics/inbound-triage.md";
  if (taskType === "icp_evaluate") return "rubrics/icp-evaluation.md";
  return "rubrics/draft.md";
}

async function defaultCallManagerReview({
  db,
  fetcher,
  input,
  maxOutputTokens,
  taskId,
  validationError,
}: {
  db: Db;
  fetcher?: typeof fetch;
  input: ManagerReviewInput;
  maxOutputTokens: number;
  taskId: string;
  validationError?: string;
}): Promise<unknown> {
  const runtime = await configuredLlmRuntime("manager");
  const result = await callLlmWithUsage({
    ...llmRuntimeInput(runtime),
    model: runtime.model,
    job: "manager-review",
    tier: "manager",
    maxOutputTokens,
    messages: [
      {
        role: "system",
        content: await loadPrompt("manager-reviewer.md"),
      },
      {
        role: "user",
        content: JSON.stringify({
          ...input,
          rubric: await loadPrompt(managerRubricPromptPath(input.taskType)),
          validation_error: validationError,
        }),
      },
    ],
    fetcher,
    recordRun: (record) =>
      recordAgentRun(db, record, {
        leadId: input.lead.id,
        taskId,
      }),
  });

  return result.content;
}

async function callManagerReviewWithValidationRetry({
  db,
  deps,
  input,
  maxOutputTokens,
  taskId,
}: {
  db: Db;
  deps: ManagerReviewDeps;
  input: ManagerReviewInput;
  maxOutputTokens: number;
  taskId: string;
}): Promise<ManagerReview> {
  const callManagerReview =
    deps.callManagerReview ??
    ((reviewInput: ManagerReviewInput, validationError?: string) =>
      defaultCallManagerReview({
        db,
        fetcher: deps.fetcher,
        input: reviewInput,
        maxOutputTokens,
        taskId,
        validationError,
      }));
  const initialOutput = await callManagerReview(input);

  try {
    return parseManagerReviewModelOutput(initialOutput);
  } catch (validationError) {
    const retryOutput = await callManagerReview(
      input,
      errorOutputRef(validationError),
    );
    return parseManagerReviewModelOutput(retryOutput);
  }
}

async function insertManagerReview({
  db,
  review,
  taskId,
}: {
  db: Db;
  review: ManagerReview;
  taskId: string;
}): Promise<void> {
  await db.insert(reviews).values([
    {
      taskId,
      reviewerTier: "manager",
      verdict: review.verdict,
      rubricScores: review.rubric_scores,
      fixInstructions: review.fix_instructions,
    },
  ]);
}

async function processScoreTask({
  db,
  deps,
  feedback,
  lead,
  now,
  task,
}: {
  db: Db;
  deps: ScoreLeadsJobDeps;
  feedback?: string;
  lead: ScoreJobLeadRow;
  now: Date;
  task: QueuedScoreTaskRow;
}): Promise<number> {
  try {
    let nextFeedback = feedback;
    let reworkCount = task.reworkCount;

    while (true) {
      const scored = await callScorerWithValidationRetry({
        db,
        deps,
      feedback: nextFeedback,
      lead,
      maxOutputTokens: workerOutputTokenCap(task.mandate, 900),
        taskId: task.id,
      });
      const review = await callManagerReviewWithValidationRetry({
        db,
        deps,
        input: {
          artifact: scored,
          lead,
          reworkCount,
          rubricId: "score.rubric.v1",
          taskType: "score",
        },
        maxOutputTokens: managerOutputTokenCap(task.mandate, 900),
        taskId: task.id,
      });

      if (review.verdict === "pass") {
        const transition = transitionLead(scorePipelineState(lead, scored), {
          type: "score_completed",
          at: now.toISOString(),
        });
        await runInTransaction(db, async (tx) => {
          await tx
            .update(leads)
            .set({
              score: scored.score,
              scoreRationale: scored.rationale,
              qualification: scored.qualification,
              roleTrack: scored.role_track,
              stage: transition.lead.stage,
              stageChangedAt: now,
              updatedAt: now,
            })
            .where(eq(leads.id, lead.id));
          await tx.insert(events).values([
            {
              leadId: transition.event.leadId,
              type: transition.event.type,
              metadata: transition.event.metadata,
              occurredAt: new Date(transition.event.occurredAt),
            },
          ]);
          await insertManagerReview({ db: tx, review, taskId: task.id });
          await updateTask({
            db: tx,
            outputRef: `lead:${lead.id}`,
            status: "approved",
            taskId: task.id,
            updatedAt: now,
          });
        });
        return 1;
      }

      if (review.verdict === "rework" && reworkCount < 2) {
        reworkCount += 1;
        await runInTransaction(db, async (tx) => {
          await insertManagerReview({ db: tx, review, taskId: task.id });
          await updateTask({
            db: tx,
            outputRef: review.fix_instructions ?? undefined,
            reworkCount,
            status: "rework",
            taskId: task.id,
            updatedAt: now,
          });
        });
        nextFeedback = review.fix_instructions ?? undefined;
        continue;
      }

      const finalVerdict = review.verdict === "rework" ? "escalate" : review.verdict;
      const finalReview =
        finalVerdict === review.verdict ? review : { ...review, verdict: finalVerdict };
      const taskStatus =
        finalVerdict === "reject"
          ? "failed"
          : finalVerdict === "escalate"
            ? "escalated"
            : "human_flagged";
      await runInTransaction(db, async (tx) => {
        await insertManagerReview({ db: tx, review: finalReview, taskId: task.id });
        await updateTask({
          db: tx,
          outputRef: finalReview.fix_instructions ?? finalReview.verdict,
          status: taskStatus,
          taskId: task.id,
          updatedAt: now,
        });
      });
      return 1;
    }
  } catch (error) {
    await updateTask({
      db,
      outputRef: errorOutputRef(error),
      status: "human_flagged",
      taskId: task.id,
      updatedAt: now,
    });
    return 1;
  }
}

async function processQueuedScoreTasks(
  db: Db,
  deps: ScoreLeadsJobDeps = {},
): Promise<ScheduledJobResult> {
  const now = deps.now ?? new Date();
  const [taskRows, leadRows, reviewRows, noteRows] = await Promise.all([
    db
      .select({
        id: tasks.id,
        leadId: tasks.leadId,
        mandate: tasks.mandate,
        reworkCount: tasks.reworkCount,
        type: tasks.type,
        status: tasks.status,
      })
      .from(tasks),
    db
      .select({
        id: leads.id,
        company: leads.company,
        companyDomain: leads.companyDomain,
        contactName: leads.contactName,
        contactRole: leads.contactRole,
        contactEmail: leads.contactEmail,
        contactXHandle: leads.contactXHandle,
        contactLinkedinUrl: leads.contactLinkedinUrl,
        roleTitle: leads.roleTitle,
        roleTrack: leads.roleTrack,
        locationType: leads.locationType,
        source: leads.source,
        sourceRef: leads.sourceRef,
        sourceUrl: leads.sourceUrl,
        stage: leads.stage,
        score: leads.score,
        qualification: leads.qualification,
        sequenceStep: leads.sequenceStep,
        reviveCount: leads.reviveCount,
        nextTouchDate: leads.nextTouchDate,
        reviveAt: leads.reviveAt,
        compNote: leads.compNote,
      })
      .from(leads),
    db
      .select({
        fixInstructions: reviews.fixInstructions,
        taskId: reviews.taskId,
        verdict: reviews.verdict,
      })
      .from(reviews),
    db
      .select({
        author: notes.author,
        body: notes.body,
        kind: notes.kind,
        leadId: notes.leadId,
      })
      .from(notes),
  ]);
  const researchByLeadId = new Map(
    noteRows
      .filter((note) => note.author === "agent" && note.kind === "company_research")
      .map((note) => [note.leadId, note.body]),
  );
  const leadById = new Map<string, ScoreJobLeadRow>(
    leadRows.map((lead) => [
      lead.id,
      { ...lead, companyResearch: researchByLeadId.get(lead.id) ?? null },
    ]),
  );
  const reworkInstructionsByTaskId = new Map<string, string>();
  for (const review of reviewRows) {
    if (review.verdict === "rework" && review.fixInstructions) {
      reworkInstructionsByTaskId.set(review.taskId, review.fixInstructions);
    }
  }
  const scoredLeadIds = new Set<string>();
  let handled = 0;

  for (const task of taskRows) {
    if (deps.maxTasks !== undefined && handled >= deps.maxTasks) break;

    if (
      (task.status !== "queued" && task.status !== "rework") ||
      task.type !== "score" ||
      task.leadId === null
    ) {
      continue;
    }

    const lead = leadById.get(task.leadId);

    if (!lead) {
      await updateTask({
        db,
        outputRef: "lead not found",
        status: "failed",
        taskId: task.id,
        updatedAt: now,
      });
      handled += 1;
      continue;
    }

    const feedback =
      task.status === "rework" ? reworkInstructionsByTaskId.get(task.id) : undefined;

    if (task.status === "rework" && !feedback) {
      await updateTask({
        db,
        outputRef: "rework task has no manager instructions",
        status: "human_flagged",
        taskId: task.id,
        updatedAt: now,
      });
      handled += 1;
      continue;
    }

    if (lead.stage !== "prospect" || lead.score !== null || scoredLeadIds.has(lead.id)) {
      await updateTask({
        db,
        outputRef: `lead:${lead.id}`,
        status: "resolved",
        taskId: task.id,
        updatedAt: now,
      });
      handled += 1;
      continue;
    }

    handled += await processScoreTask({
      db,
      deps,
      feedback,
      lead,
      now,
      task,
    });
    scoredLeadIds.add(lead.id);
  }

  return {
    itemsProcessed: handled,
    summary:
      handled === 0
        ? "no queued score tasks"
        : `processed ${handled} score task${handled === 1 ? "" : "s"}`,
  };
}

export async function scoreLeadsJob(
  db: Db,
  deps: ScoreLeadsJobDeps = {},
): Promise<ScheduledJobResult> {
  const queued = await enqueueRoutedTasks({
    db,
    allowedTypes: ["score"],
    limit: deps.maxTasks,
    now: deps.now,
  });
  const processed = await processQueuedScoreTasks(db, deps);

  return {
    itemsProcessed: queued.itemsProcessed + processed.itemsProcessed,
    summary: `${queued.summary}; ${processed.summary}`,
  };
}

type QueuedDraftTaskRow = {
  id: string;
  leadId: string | null;
  mandate: TaskMandate;
  reworkCount: number;
  status: string;
  type: string;
};

type CadenceJobLeadRow = DraftLeadInput & {
  compNote: string | null;
  contactLinkedinUrl: string | null;
  contactXHandle: string | null;
  locationType: "remote" | "phoenix" | "hybrid" | "other";
  nextTouchDate: Date | null;
  qualification: Qualification | null;
  reviveAt: Date | null;
  reviveCount: number;
  roleTrack: "swe" | "fde" | "sales_eng" | "other";
  score: number | null;
  sequenceStep: number;
  stage: LeadPipelineState["stage"];
};

type DraftModelCallResult = {
  agentRunId: string;
  model: string;
  output: unknown;
};

type CadenceTickJobDeps = ManagerReviewDeps & {
  callDraftModel?: (
    input: DraftInput,
    feedback?: string,
  ) => Promise<DraftModelCallResult>;
  maxTasks?: number;
  now?: Date;
};

function draftStepForLead(lead: CadenceJobLeadRow): 1 | 2 | 3 | 4 | null {
  if (lead.stage === "qualified") {
    return 1;
  }

  if (lead.stage === "in_sequence" && lead.sequenceStep >= 1 && lead.sequenceStep < 4) {
    return (lead.sequenceStep + 1) as 2 | 3 | 4;
  }

  return null;
}

function draftKey(leadId: string, sequenceStep: number): string {
  return `${leadId}:${sequenceStep}`;
}

async function recordDraftAgentRun({
  db,
  leadId,
  record,
  taskId,
}: {
  db: Db;
  leadId: string;
  record: AgentRunRecord;
  taskId: string;
}): Promise<string> {
  const [run] = await db
    .insert(agentRuns)
    .values({
      job: record.job,
      taskId,
      leadId,
      tier: record.tier,
      model: record.model,
      provider: record.provider,
      promptTokens: record.promptTokens,
      completionTokens: record.completionTokens,
      promptChars: record.promptChars,
      maxOutputTokens: record.maxOutputTokens,
      usageSource: record.usageSource,
      costSource: record.costSource,
      costUsd: record.costUsd.toFixed(6),
      latencyMs: record.latencyMs,
      status: record.status,
      error: record.error,
    })
    .returning({ id: agentRuns.id });

  if (!run) {
    throw new Error("agent run write did not return an id");
  }

  return run.id;
}

async function defaultCallDraftModel({
  db,
  feedback,
  fetcher,
  input,
  maxOutputTokens,
  taskId,
}: {
  db: Db;
  feedback?: string;
  fetcher?: typeof fetch;
  input: DraftInput;
  maxOutputTokens: number;
  taskId: string;
}): Promise<DraftModelCallResult> {
  const runtime = await configuredLlmRuntime("worker");
  const model = runtime.model;
  let agentRunId: string | null = null;
  const result = await callLlmWithUsage({
    ...llmRuntimeInput(runtime),
    model,
    job: "drafter",
    tier: "worker",
    maxOutputTokens,
    messages: [
      {
        role: "system",
        content: `${await loadPrompt("drafter.md")}\n\n${await loadPrompt("positioning.md")}`,
      },
      {
        role: "user",
        content: JSON.stringify({ input, feedback }),
      },
    ],
    fetcher,
    recordRun: async (record) => {
      agentRunId = await recordDraftAgentRun({
        db,
        leadId: input.lead.id,
        record,
        taskId,
      });
    },
  });

  if (!agentRunId) {
    throw new Error("drafter agent run was not recorded");
  }

  return {
    agentRunId,
    model,
    output: parseJsonModelContent(result.content),
  };
}

async function buildDraftWithValidationRetry({
  db,
  deps,
  feedback,
  input,
  maxOutputTokens,
  taskId,
}: {
  db: Db;
  deps: CadenceTickJobDeps;
  feedback?: string;
  input: DraftInput;
  maxOutputTokens: number;
  taskId: string;
}): Promise<{
  agentRunId: string;
  draft: BuiltDraft;
  model: string;
}> {
  const callDraftModel =
    deps.callDraftModel ??
    ((draftInput: DraftInput, draftFeedback?: string) =>
      defaultCallDraftModel({
        db,
        feedback: draftFeedback,
        fetcher: deps.fetcher,
        input: draftInput,
        maxOutputTokens,
        taskId,
      }));
  const initial = await callDraftModel(input, feedback);

  try {
    const draft = await buildDraft({
      input,
      callDraftModel: async () => initial.output,
    });
    return { agentRunId: initial.agentRunId, draft, model: initial.model };
  } catch (validationError) {
    const retry = await callDraftModel(
      input,
      [feedback, errorOutputRef(validationError)].filter(Boolean).join("\n\n"),
    );
    const draft = await buildDraft({
      input,
      callDraftModel: async () => retry.output,
    });
    return { agentRunId: retry.agentRunId, draft, model: retry.model };
  }
}

async function processDraftTask({
  db,
  deps,
  feedback,
  lead,
  now,
  priorTouches,
  task,
}: {
  db: Db;
  deps: CadenceTickJobDeps;
  feedback?: string;
  lead: CadenceJobLeadRow;
  now: Date;
  priorTouches: DraftInput["priorTouches"];
  task: QueuedDraftTaskRow;
}): Promise<{
  draftCreated: boolean;
  handled: number;
}> {
  const sequenceStep = draftStepForLead(lead);

  if (!sequenceStep) {
    await updateTask({
      db,
      outputRef: "lead is not eligible for another sequence draft",
      status: "resolved",
      taskId: task.id,
      updatedAt: now,
    });
    return { draftCreated: false, handled: 1 };
  }

  try {
    let nextFeedback = feedback;
    let reworkCount = task.reworkCount;
    const input: DraftInput = {
      lead,
      priorTouches: [...priorTouches],
      sequenceStep,
    };

    while (true) {
      const generated = await buildDraftWithValidationRetry({
        db,
        deps,
        feedback: nextFeedback,
        input,
        maxOutputTokens: workerOutputTokenCap(task.mandate, 1200),
        taskId: task.id,
      });

      if (generated.draft.status === "needs_research") {
        await updateTask({
          db,
          outputRef: generated.draft.riskNotes.slice(0, 250),
          status: "human_flagged",
          taskId: task.id,
          updatedAt: now,
        });
        return { draftCreated: false, handled: 1 };
      }

      const readyDraft = generated.draft;

      const review = await callManagerReviewWithValidationRetry({
        db,
        deps,
        input: {
          artifact: readyDraft,
          lead,
          reworkCount,
          rubricId: "draft.rubric.v1",
          taskType: "draft",
        },
        maxOutputTokens: managerOutputTokenCap(task.mandate, 1200),
        taskId: task.id,
      });

      if (review.verdict === "pass") {
        const draftCreated = await runInTransaction(db, async (tx) => {
          const draftInsert = tx.insert(drafts).values([
            {
              leadId: lead.id,
              sequenceStep: readyDraft.sequenceStep,
              channel: readyDraft.channel,
              subject: readyDraft.subject,
              body: readyDraft.body,
              status: "pending_review",
              model: generated.model,
              agentRunId: generated.agentRunId,
            },
          ]);
          if (
            "onConflictDoNothing" in draftInsert &&
            typeof draftInsert.onConflictDoNothing === "function"
          ) {
            const insert = draftInsert.onConflictDoNothing({
              target: [drafts.leadId, drafts.sequenceStep],
            });

            if ("returning" in insert && typeof insert.returning === "function") {
              const rows = await insert.returning({ id: drafts.id });

              if (rows.length !== 1) {
                await updateTask({
                  db: tx,
                  outputRef: `draft:${lead.id}:${readyDraft.sequenceStep}`,
                  status: "resolved",
                  taskId: task.id,
                  updatedAt: now,
                });
                return false;
              }
            } else {
              await insert;
            }
          } else {
            await draftInsert;
          }
          await insertManagerReview({ db: tx, review, taskId: task.id });
          await updateTask({
            db: tx,
            outputRef: `draft:${lead.id}:${readyDraft.sequenceStep}`,
            status: "approved",
            taskId: task.id,
            updatedAt: now,
          });
          return true;
        });
        return { draftCreated, handled: 1 };
      }

      if (review.verdict === "rework" && reworkCount < 2) {
        reworkCount += 1;
        await runInTransaction(db, async (tx) => {
          await insertManagerReview({ db: tx, review, taskId: task.id });
          await updateTask({
            db: tx,
            outputRef: review.fix_instructions ?? undefined,
            reworkCount,
            status: "rework",
            taskId: task.id,
            updatedAt: now,
          });
        });
        nextFeedback = review.fix_instructions ?? undefined;
        continue;
      }

      const finalVerdict = review.verdict === "rework" ? "escalate" : review.verdict;
      const finalReview =
        finalVerdict === review.verdict ? review : { ...review, verdict: finalVerdict };
      const taskStatus =
        finalVerdict === "reject"
          ? "failed"
          : finalVerdict === "escalate"
            ? "escalated"
            : "human_flagged";
      await runInTransaction(db, async (tx) => {
        await insertManagerReview({ db: tx, review: finalReview, taskId: task.id });
        await updateTask({
          db: tx,
          outputRef: finalReview.fix_instructions ?? finalReview.verdict,
          status: taskStatus,
          taskId: task.id,
          updatedAt: now,
        });
      });
      return { draftCreated: false, handled: 1 };
    }
  } catch (error) {
    await updateTask({
      db,
      outputRef: errorOutputRef(error),
      status: "human_flagged",
      taskId: task.id,
      updatedAt: now,
    });
    return { draftCreated: false, handled: 1 };
  }
}

async function processQueuedDraftTasks(
  db: Db,
  deps: CadenceTickJobDeps = {},
): Promise<ScheduledJobResult> {
  const now = deps.now ?? new Date();
  const [taskRows, leadRows, touchRows, draftRows, reviewRows] = await Promise.all([
    db
      .select({
        id: tasks.id,
        leadId: tasks.leadId,
        mandate: tasks.mandate,
        reworkCount: tasks.reworkCount,
        status: tasks.status,
        type: tasks.type,
      })
      .from(tasks),
    db
      .select({
        id: leads.id,
        company: leads.company,
        companyDomain: leads.companyDomain,
        contactName: leads.contactName,
        contactRole: leads.contactRole,
        contactEmail: leads.contactEmail,
        contactXHandle: leads.contactXHandle,
        contactLinkedinUrl: leads.contactLinkedinUrl,
        roleTitle: leads.roleTitle,
        roleTrack: leads.roleTrack,
        locationType: leads.locationType,
        source: leads.source,
        sourceRef: leads.sourceRef,
        sourceUrl: leads.sourceUrl,
        stage: leads.stage,
        score: leads.score,
        qualification: leads.qualification,
        nextTouchDate: leads.nextTouchDate,
        sequenceStep: leads.sequenceStep,
        reviveAt: leads.reviveAt,
        reviveCount: leads.reviveCount,
        compNote: leads.compNote,
      })
      .from(leads),
    db
      .select({
        leadId: touches.leadId,
        channel: touches.channel,
        subject: touches.subject,
        bodyFinal: touches.bodyFinal,
        sentAt: touches.sentAt,
      })
      .from(touches),
    db
      .select({
        leadId: drafts.leadId,
        sequenceStep: drafts.sequenceStep,
        status: drafts.status,
      })
      .from(drafts),
    db
      .select({
        fixInstructions: reviews.fixInstructions,
        taskId: reviews.taskId,
        verdict: reviews.verdict,
      })
      .from(reviews),
  ]);
  const leadById = new Map(leadRows.map((lead) => [lead.id, lead]));
  const draftKeys = new Set(
    draftRows.map((draft) => draftKey(draft.leadId, draft.sequenceStep)),
  );
  const reworkInstructionsByTaskId = new Map<string, string>();
  for (const review of reviewRows) {
    if (review.verdict === "rework" && review.fixInstructions) {
      reworkInstructionsByTaskId.set(review.taskId, review.fixInstructions);
    }
  }
  let handled = 0;

  for (const task of taskRows) {
    if (deps.maxTasks !== undefined && handled >= deps.maxTasks) break;

    if (
      (task.status !== "queued" && task.status !== "rework") ||
      task.type !== "draft" ||
      task.leadId === null
    ) {
      continue;
    }

    const lead = leadById.get(task.leadId);

    if (!lead) {
      await updateTask({
        db,
        outputRef: "lead not found",
        status: "failed",
        taskId: task.id,
        updatedAt: now,
      });
      handled += 1;
      continue;
    }

    const sequenceStep = draftStepForLead(lead);
    const feedback =
      task.status === "rework" ? reworkInstructionsByTaskId.get(task.id) : undefined;

    if (task.status === "rework" && !feedback) {
      await updateTask({
        db,
        outputRef: "rework task has no manager instructions",
        status: "human_flagged",
        taskId: task.id,
        updatedAt: now,
      });
      handled += 1;
      continue;
    }

    if (!sequenceStep || draftKeys.has(draftKey(lead.id, sequenceStep))) {
      await updateTask({
        db,
        outputRef: sequenceStep ? `draft:${lead.id}:${sequenceStep}` : "no next draft step",
        status: "resolved",
        taskId: task.id,
        updatedAt: now,
      });
      handled += 1;
      continue;
    }

    if (
      !(await claimTask({
        db,
        status: task.status as "queued" | "rework",
        taskId: task.id,
        updatedAt: now,
      }))
    ) {
      continue;
    }

    const result = await processDraftTask({
      db,
      deps,
      feedback,
      lead,
      now,
      priorTouches: touchRows
        .filter((touch) => touch.leadId === lead.id)
        .map((touch) => ({
          bodyFinal: touch.bodyFinal,
          channel: touch.channel,
          subject: touch.subject,
          sentAt: touch.sentAt,
        })),
      task,
    });
    handled += result.handled;

    if (result.draftCreated && sequenceStep) {
      draftKeys.add(draftKey(lead.id, sequenceStep));
    }
  }

  return {
    itemsProcessed: handled,
    summary:
      handled === 0
        ? "no queued draft tasks"
        : `processed ${handled} draft task${handled === 1 ? "" : "s"}`,
  };
}

async function reviveDueLeads(db: Db, now: Date): Promise<number> {
  const today = now.toISOString().slice(0, 10);
  const leadRows = await db
    .select({
      id: leads.id,
      stage: leads.stage,
      score: leads.score,
      qualification: leads.qualification,
      sequenceStep: leads.sequenceStep,
      reviveCount: leads.reviveCount,
      nextTouchDate: leads.nextTouchDate,
      reviveAt: leads.reviveAt,
    })
    .from(leads);
  let revived = 0;

  for (const lead of leadRows) {
    const reviveAt = dateOnly(lead.reviveAt);

    if (
      lead.stage !== "closed_lost" ||
      !reviveAt ||
      reviveAt > today ||
      lead.reviveCount >= 1
    ) {
      continue;
    }

    const transition = transitionLead(
      pipelineStateFromLead({
        leadId: lead.id,
        stage: lead.stage,
        score: lead.score,
        qualification: lead.qualification,
        sequenceStep: lead.sequenceStep,
        reviveCount: lead.reviveCount,
        nextTouchDate: lead.nextTouchDate,
        reviveAt: lead.reviveAt,
      }),
      {
        type: "revive_due",
        at: now.toISOString(),
        today,
      },
    );
    await runInTransaction(db, async (tx) => {
      await tx
        .update(leads)
        .set({
          stage: transition.lead.stage,
          score: transition.lead.score,
          qualification: transition.lead.qualification,
          sequenceStep: transition.lead.sequenceStep,
          reviveCount: transition.lead.reviveCount,
          nextTouchDate: dateFromDateOnly(transition.lead.nextTouchDate),
          reviveAt: dateFromDateOnly(transition.lead.reviveAt),
          stageChangedAt: now,
          updatedAt: now,
        })
        .where(eq(leads.id, lead.id));
      await tx.insert(events).values([
        {
          leadId: transition.event.leadId,
          type: transition.event.type,
          metadata: transition.event.metadata,
          occurredAt: new Date(transition.event.occurredAt),
        },
      ]);
    });
    revived += 1;
  }

  return revived;
}

export async function cadenceTickJob(
  db: Db,
  deps: CadenceTickJobDeps = {},
): Promise<ScheduledJobResult> {
  const now = deps.now ?? new Date();
  const revived = await reviveDueLeads(db, now);
  const queued = await enqueueRoutedTasks({
    db,
    allowedTypes: ["draft", "research", "score"],
    limit: deps.maxTasks,
    now,
  });
  const processed = await processQueuedDraftTasks(db, { ...deps, now });

  return {
    itemsProcessed: revived + queued.itemsProcessed + processed.itemsProcessed,
    summary: `revived ${revived} lead${revived === 1 ? "" : "s"}; ${queued.summary}; ${processed.summary}`,
  };
}

export async function draftQualifiedLeadsJob(
  db: Db,
  deps: CadenceTickJobDeps = {},
): Promise<ScheduledJobResult> {
  const queued = await enqueueRoutedTasks({
    db,
    allowedTypes: ["draft"],
    limit: deps.maxTasks,
    now: deps.now,
  });
  const processed = await processQueuedDraftTasks(db, deps);

  return {
    itemsProcessed: queued.itemsProcessed + processed.itemsProcessed,
    summary: `${queued.summary}; ${processed.summary}`,
  };
}

type DailyDigestJobDeps = {
  callDailyDigestModel?: (
    snapshot: DailyDigestSnapshot,
    validationError?: string,
  ) => Promise<unknown>;
  fetcher?: typeof fetch;
  now?: Date;
};

function parseDailyDigestModelOutput(output: unknown): string {
  return validateDailyDigestNarrative(
    typeof output === "string" ? parseJsonModelContent(output) : output,
  ).narrative;
}

async function defaultCallDailyDigestModel({
  db,
  fetcher,
  snapshot,
  validationError,
}: {
  db: Db;
  fetcher?: typeof fetch;
  snapshot: DailyDigestSnapshot;
  validationError?: string;
}): Promise<unknown> {
  const runtime = await configuredLlmRuntime("manager");
  const result = await callLlmWithUsage({
    ...llmRuntimeInput(runtime),
    model: runtime.model,
    job: "daily-digest",
    tier: "manager",
    maxOutputTokens: 800,
    messages: [
      {
        role: "system",
        content: await loadPrompt("daily-digest.md"),
      },
      {
        role: "user",
        content: JSON.stringify({ snapshot, validation_error: validationError }),
      },
    ],
    fetcher,
    recordRun: (record) =>
      recordAgentRun(db, record, {
        leadId: null,
        taskId: null,
      }),
  });

  return result.content;
}

async function callDailyDigestWithValidationRetry({
  db,
  deps,
  snapshot,
}: {
  db: Db;
  deps: DailyDigestJobDeps;
  snapshot: DailyDigestSnapshot;
}): Promise<string> {
  const callDailyDigestModel =
    deps.callDailyDigestModel ??
    ((input: DailyDigestSnapshot, validationError?: string) =>
      defaultCallDailyDigestModel({
        db,
        fetcher: deps.fetcher,
        snapshot: input,
        validationError,
      }));
  const initialOutput = await callDailyDigestModel(snapshot, undefined);

  try {
    return parseDailyDigestModelOutput(initialOutput);
  } catch (validationError) {
    const retryOutput = await callDailyDigestModel(
      snapshot,
      errorOutputRef(validationError),
    );
    return parseDailyDigestModelOutput(retryOutput);
  }
}

export async function dailyDigestJob(
  db: Db,
  deps: DailyDigestJobDeps = {},
): Promise<ScheduledJobResult> {
  const now = deps.now ?? new Date();
  const digestDate = phoenixDate(now);
  const existingDigests = await db
    .select({ digestDate: dailyDigests.digestDate })
    .from(dailyDigests);

  if (existingDigests.some((digest) => dateOnly(digest.digestDate) === digestDate)) {
    return {
      itemsProcessed: 0,
      summary: "daily digest already exists",
    };
  }

  const [draftRows, taskRows, touchRows, eventRows, reviewRows, runRows, settingRows] =
    await Promise.all([
      db.select({ status: drafts.status }).from(drafts),
      db.select({ status: tasks.status }).from(tasks),
      db
        .select({
          direction: touches.direction,
          sentAt: touches.sentAt,
        })
        .from(touches),
      db
        .select({
          occurredAt: events.occurredAt,
          type: events.type,
        })
        .from(events),
      db
        .select({
          createdAt: reviews.createdAt,
          verdict: reviews.verdict,
        })
        .from(reviews),
      db
        .select({
          costUsd: agentRuns.costUsd,
          createdAt: agentRuns.createdAt,
        })
        .from(agentRuns),
      db.select({ dailySendCap: settings.dailySendCap }).from(settings),
    ]);
  const budgetLimitUsd = monthlyBudgetLimitUsd({
    LLM_MONTHLY_BUDGET_USD: process.env.LLM_MONTHLY_BUDGET_USD,
  });
  const snapshot = buildDailyDigestSnapshot(
    {
      drafts: draftRows,
      tasks: taskRows,
      touches: touchRows,
      events: eventRows,
      reviews: reviewRows,
      runs: runRows,
      settings: settingRows[0] ?? null,
    },
    now,
    budgetLimitUsd,
  );
  const persistedDate = dateFromDateOnly(snapshot.date);

  if (!persistedDate) {
    throw new Error("daily digest date could not be persisted");
  }

  const fallbackNarrative = deterministicDigestNarrative(snapshot);
  const digestReservation = db.insert(dailyDigests).values([
    {
      digestDate: persistedDate,
      narrative: fallbackNarrative,
      queueSummary: snapshot.queue,
      generatedAt: now,
    },
  ]);
  let claimed = true;

  if (
    "onConflictDoNothing" in digestReservation &&
    typeof digestReservation.onConflictDoNothing === "function"
  ) {
    const reservation = digestReservation.onConflictDoNothing({
      target: dailyDigests.digestDate,
    });

    if ("returning" in reservation && typeof reservation.returning === "function") {
      const rows = await reservation.returning({ id: dailyDigests.id });
      claimed = rows.length === 1;
    } else {
      await reservation;
    }
  } else {
    await digestReservation;
  }

  if (!claimed) {
    return {
      itemsProcessed: 0,
      summary: "daily digest already exists",
    };
  }

  if (!snapshot.budget.exceeded) {
    try {
      const narrative = await callDailyDigestWithValidationRetry({ db, deps, snapshot });
      await db
        .update(dailyDigests)
        .set({
          narrative,
          queueSummary: snapshot.queue,
          generatedAt: now,
          updatedAt: now,
        })
        .where(eq(dailyDigests.digestDate, persistedDate));
    } catch (error) {
      await db.delete(dailyDigests).where(eq(dailyDigests.digestDate, persistedDate));
      throw error;
    }
  }

  return {
    itemsProcessed: 1,
    summary: "created daily digest",
  };
}

function notesForLead(
  noteRows: readonly ExistingLeadNoteWithLeadId[],
  leadId: string,
): ExistingLeadNote[] {
  return noteRows
    .filter((note) => note.leadId === leadId)
    .map((note) => ({
      author: note.author,
      kind: note.kind,
      body: note.body,
    }));
}

type ExistingLeadNoteWithLeadId = ExistingLeadNote & {
  leadId: string;
};

async function processBriefTask({
  db,
  deps,
  lead,
  now,
  task,
}: {
  db: Db;
  deps: BuildBriefsJobDeps;
  lead: BriefJobLeadRow;
  now: Date;
  task: QueuedBriefTaskRow;
}): Promise<{
  briefCreated: boolean;
  handled: number;
}> {
  try {
    const buildResearchPacket = deps.buildResearchPacket ?? buildBriefResearchPacket;
    const packet = await buildResearchPacket({
      fetcher: deps.fetcher,
      lead,
      now,
    });
    const result = await buildBriefFromResearchPacket({
      packet,
      callBriefModel:
        deps.callBriefModel ??
        ((modelPacket) =>
          defaultCallBriefModel({
            db,
            fetcher: deps.fetcher,
            packet: modelPacket,
            maxOutputTokens: outputTokenCap(task.mandate, 2000),
            taskId: task.id,
          })),
    });

    if (result.status === "needs_research") {
      await updateTask({
        db,
        outputRef: result.riskNotes.slice(0, 250),
        status: "human_flagged",
        taskId: task.id,
        updatedAt: now,
      });
      return { briefCreated: false, handled: 1 };
    }

    await db.insert(briefs).values([
      {
        leadId: lead.id,
        bodyMd: result.bodyMd,
        sources: result.sources,
        generatedAt: result.generatedAt,
        stale: false,
      },
    ]);
    await updateTask({
      db,
      outputRef: `brief:${lead.id}`,
      status: "produced",
      taskId: task.id,
      updatedAt: now,
    });
    return { briefCreated: true, handled: 1 };
  } catch (error) {
    await updateTask({
      db,
      outputRef: errorOutputRef(error),
      status: "failed",
      taskId: task.id,
      updatedAt: now,
    });
    return { briefCreated: false, handled: 1 };
  }
}

async function processWatchoutNoteTask({
  brief,
  db,
  deps,
  existingNotes,
  lead,
  now,
  task,
}: {
  brief: ExistingBriefRow;
  db: Db;
  deps: BuildBriefsJobDeps;
  existingNotes: readonly ExistingLeadNote[];
  lead: BriefJobLeadRow;
  now: Date;
  task: QueuedBriefTaskRow;
}): Promise<{
  handled: number;
  noteCreated: boolean;
}> {
  try {
    const output = deps.callWatchoutModel
      ? await deps.callWatchoutModel({ brief, existingNotes, lead })
      : await defaultCallWatchoutModel({
          brief,
          db,
          existingNotes,
          fetcher: deps.fetcher,
          lead,
          maxOutputTokens: outputTokenCap(task.mandate, 500),
          taskId: task.id,
        });
    const watchout = normalizeWatchoutModelOutput(output);

    if ("skip" in watchout) {
      await updateTask({
        db,
        outputRef: `note:existing:${lead.id}`,
        status: "resolved",
        taskId: task.id,
        updatedAt: now,
      });
      return { handled: 1, noteCreated: false };
    }

    const note = createAiWatchoutNote({
      body: watchout.body,
      existingNotes,
      leadId: lead.id,
    });

    if (note) {
      const noteInsert = db.insert(notes).values([note]);

      if (
        "onConflictDoNothing" in noteInsert &&
        typeof noteInsert.onConflictDoNothing === "function"
      ) {
        await noteInsert.onConflictDoNothing({
          target: notes.leadId,
          where: sql`${notes.author} = 'agent' and ${notes.kind} = 'ai_watchout'`,
        });
      } else {
        await noteInsert;
      }
    }

    await updateTask({
      db,
      outputRef: note ? `note:${lead.id}` : `note:existing:${lead.id}`,
      status: note ? "produced" : "resolved",
      taskId: task.id,
      updatedAt: now,
    });
    return { handled: 1, noteCreated: note !== null };
  } catch (error) {
    await updateTask({
      db,
      outputRef: errorOutputRef(error),
      status: "failed",
      taskId: task.id,
      updatedAt: now,
    });
    return { handled: 1, noteCreated: false };
  }
}

async function processQueuedBriefTasks(
  db: Db,
  deps: BuildBriefsJobDeps = {},
): Promise<ScheduledJobResult> {
  const now = deps.now ?? new Date();

  if (await monthlyBriefBudgetExceeded(db, now)) {
    return {
      itemsProcessed: 0,
      summary: "monthly LLM budget reached",
    };
  }

  const [taskRows, leadRows, briefRows, noteRows] = await Promise.all([
    db
      .select({
        id: tasks.id,
        leadId: tasks.leadId,
        mandate: tasks.mandate,
        type: tasks.type,
        status: tasks.status,
      })
      .from(tasks),
    db
      .select({
        id: leads.id,
        company: leads.company,
        companyDomain: leads.companyDomain,
        contactName: leads.contactName,
        contactRole: leads.contactRole,
        contactEmail: leads.contactEmail,
        contactXHandle: leads.contactXHandle,
        contactLinkedinUrl: leads.contactLinkedinUrl,
        roleTitle: leads.roleTitle,
        source: leads.source,
        sourceRef: leads.sourceRef,
        sourceUrl: leads.sourceUrl,
      })
      .from(leads),
    db
      .select({
        leadId: briefs.leadId,
        bodyMd: briefs.bodyMd,
        sources: briefs.sources,
        generatedAt: briefs.generatedAt,
      })
      .from(briefs),
    db
      .select({
        leadId: notes.leadId,
        author: notes.author,
        kind: notes.kind,
        body: notes.body,
      })
      .from(notes),
  ]);
  const leadById = new Map(leadRows.map((lead) => [lead.id, lead]));
  const briefByLeadId = new Map(briefRows.map((brief) => [brief.leadId, brief]));
  const briefCreatedLeadIds = new Set<string>();
  const aiWatchoutLeadIds = new Set(
    noteRows
      .filter((note) => note.author === "agent" && note.kind === "ai_watchout")
      .map((note) => note.leadId),
  );
  let handled = 0;

  for (const task of taskRows) {
    if (deps.maxTasks !== undefined && handled >= deps.maxTasks) break;

    if (
      task.status !== "queued" ||
      task.leadId === null ||
      (task.type !== "brief" && task.type !== "watchout_note")
    ) {
      continue;
    }

    const lead = leadById.get(task.leadId);

    if (!lead) {
      await updateTask({
        db,
        outputRef: "lead not found",
        status: "failed",
        taskId: task.id,
        updatedAt: now,
      });
      handled += 1;
      continue;
    }

    if (task.type === "brief") {
      if (briefByLeadId.has(task.leadId) || briefCreatedLeadIds.has(task.leadId)) {
        await updateTask({
          db,
          outputRef: `brief:${task.leadId}`,
          status: "resolved",
          taskId: task.id,
          updatedAt: now,
        });
        handled += 1;
        continue;
      }

      if (!(await claimTask({
        db,
        status: "queued",
        taskId: task.id,
        updatedAt: now,
      }))) {
        continue;
      }

      const briefResult = await processBriefTask({
        db,
        deps,
        lead,
        now,
        task,
      });
      handled += briefResult.handled;

      if (briefResult.briefCreated) {
        briefCreatedLeadIds.add(task.leadId);
      }
      continue;
    }

    const brief = briefByLeadId.get(task.leadId);

    if (!brief) {
      await updateTask({
        db,
        outputRef: "brief not found",
        status: "human_flagged",
        taskId: task.id,
        updatedAt: now,
      });
      handled += 1;
      continue;
    }

    if (aiWatchoutLeadIds.has(task.leadId)) {
      await updateTask({
        db,
        outputRef: `note:existing:${task.leadId}`,
        status: "resolved",
        taskId: task.id,
        updatedAt: now,
      });
      handled += 1;
      continue;
    }

    if (!(await claimTask({
      db,
      status: "queued",
      taskId: task.id,
      updatedAt: now,
    }))) {
      continue;
    }

    const watchoutResult = await processWatchoutNoteTask({
      brief,
      db,
      deps,
      existingNotes: notesForLead(noteRows, task.leadId),
      lead,
      now,
      task,
    });
    handled += watchoutResult.handled;

    if (watchoutResult.noteCreated) {
      aiWatchoutLeadIds.add(task.leadId);
    }
  }

  return {
    itemsProcessed: handled,
    summary:
      handled === 0
        ? "no queued brief tasks"
        : `processed ${handled} brief task${handled === 1 ? "" : "s"}`,
  };
}

export async function buildBriefsJob(
  db: Db,
  deps: BuildBriefsJobDeps = {},
): Promise<ScheduledJobResult> {
  const queued = await enqueueRoutedTasks({
    db,
    allowedTypes: ["brief", "watchout_note"],
    limit: deps.maxTasks,
    now: deps.now,
  });
  const processed = await processQueuedBriefTasks(db, deps);

  return {
    itemsProcessed: queued.itemsProcessed + processed.itemsProcessed,
    summary: `${queued.summary}; ${processed.summary}`,
  };
}

type ResearchLeadsJobDeps = {
  buildResearchPacket?: typeof buildBriefResearchPacket;
  callManagerReview?: ManagerReviewDeps["callManagerReview"];
  callResearchModel?: (packet: BriefResearchPacket, feedback?: string) => Promise<unknown>;
  fetcher?: typeof fetch;
  maxTasks?: number;
  now?: Date;
};

async function defaultCallResearchModel({
  db,
  fetcher,
  feedback,
  packet,
  taskId,
  maxOutputTokens,
}: {
  db: Db;
  fetcher?: typeof fetch;
  feedback?: string;
  packet: BriefResearchPacket;
  taskId: string;
  maxOutputTokens: number;
}): Promise<unknown> {
  const runtime = await configuredLlmRuntime("worker");
  const result = await callLlmWithUsage({
    ...llmRuntimeInput(runtime),
    model: runtime.model,
    job: "opportunity-research",
    tier: "worker",
    maxOutputTokens,
    messages: [
      { role: "system", content: await loadPrompt("opportunity-researcher.md") },
      {
        role: "user",
        content: JSON.stringify({
          ...packet,
          feedback: feedback ?? null,
          source_index: packet.sources.map((source, index) => ({
            id: `S${index + 1}`,
            kind: source.kind,
            snippet: source.snippet,
            url: source.url,
          })),
        }),
      },
    ],
    fetcher,
    recordRun: (record) => recordAgentRun(db, record, {
      leadId: packet.lead.id,
      taskId,
    }),
  });

  return result.content;
}

function parseResearchModelOutput(output: unknown) {
  return parseOpportunityResearch(
    typeof output === "string" ? parseJsonModelContent(output) : output,
  );
}

async function callResearchWithValidationRetry({
  db,
  deps,
  feedback,
  packet,
  taskId,
  maxOutputTokens,
}: {
  db: Db;
  deps: ResearchLeadsJobDeps;
  feedback?: string;
  packet: BriefResearchPacket;
  taskId: string;
  maxOutputTokens: number;
}) {
  const callResearchModel =
    deps.callResearchModel ??
    ((modelPacket: BriefResearchPacket, modelFeedback?: string) =>
      defaultCallResearchModel({
        db,
        fetcher: deps.fetcher,
        feedback: modelFeedback,
        maxOutputTokens,
        packet: modelPacket,
        taskId,
      }));
  const initialOutput = await callResearchModel(packet, feedback);

  try {
    return parseResearchModelOutput(initialOutput);
  } catch (validationError) {
    const retryOutput = await callResearchModel(
      packet,
      [feedback, errorOutputRef(validationError)].filter(Boolean).join("\n\n"),
    );
    return parseResearchModelOutput(retryOutput);
  }
}

function researchReviewWithQualityGate({
  report,
  review,
}: {
  report: ResearchQualityReport;
  review: ManagerReview;
}): ManagerReview {
  const deterministicScore = {
    pass: report.passed,
    reason: `Deterministic research score: ${report.score}/100. ${report.required_changes.join(" ") || "All required checks passed."}`,
  };

  if (report.passed || review.verdict !== "pass") {
    return {
      ...review,
      rubric_scores: { ...review.rubric_scores, deterministic_quality: deterministicScore },
    };
  }

  return {
    verdict: "rework",
    rubric_scores: { ...review.rubric_scores, deterministic_quality: deterministicScore },
    fix_instructions: report.required_changes.join(" "),
  };
}

async function processQueuedResearchTasks(
  db: Db,
  deps: ResearchLeadsJobDeps = {},
): Promise<ScheduledJobResult> {
  const now = deps.now ?? new Date();
  const [taskRows, leadRows, noteRows, reviewRows] = await Promise.all([
    db
      .select({
        id: tasks.id,
        leadId: tasks.leadId,
        mandate: tasks.mandate,
        reworkCount: tasks.reworkCount,
        status: tasks.status,
        type: tasks.type,
      })
      .from(tasks),
    db
      .select({
        id: leads.id,
        company: leads.company,
        companyDomain: leads.companyDomain,
        contactName: leads.contactName,
        contactRole: leads.contactRole,
        contactEmail: leads.contactEmail,
        contactXHandle: leads.contactXHandle,
        contactLinkedinUrl: leads.contactLinkedinUrl,
        roleTitle: leads.roleTitle,
        source: leads.source,
        sourceRef: leads.sourceRef,
        sourceUrl: leads.sourceUrl,
        stage: leads.stage,
        score: leads.score,
      })
      .from(leads),
    db
      .select({ author: notes.author, kind: notes.kind, leadId: notes.leadId })
      .from(notes),
    db
      .select({ fixInstructions: reviews.fixInstructions, taskId: reviews.taskId, verdict: reviews.verdict })
      .from(reviews),
  ]);
  const leadById = new Map(leadRows.map((lead) => [lead.id, lead]));
  const researchedLeadIds = new Set(
    noteRows
      .filter((note) => note.author === "agent" && note.kind === "company_research")
      .map((note) => note.leadId),
  );
  const reworkInstructionsByTaskId = new Map(
    reviewRows
      .filter((review) => review.verdict === "rework" && Boolean(review.fixInstructions))
      .map((review) => [review.taskId, review.fixInstructions as string]),
  );
  let handled = 0;

  for (const task of taskRows) {
    if (deps.maxTasks !== undefined && handled >= deps.maxTasks) break;
    if ((task.status !== "queued" && task.status !== "rework") || task.type !== "research" || task.leadId === null) continue;

    const lead = leadById.get(task.leadId);
    if (!lead) {
      await updateTask({ db, outputRef: "lead not found", status: "failed", taskId: task.id, updatedAt: now });
      handled += 1;
      continue;
    }
    if (lead.stage !== "prospect" || lead.score !== null || researchedLeadIds.has(lead.id)) {
      await updateTask({ db, outputRef: `research:${lead.id}`, status: "resolved", taskId: task.id, updatedAt: now });
      handled += 1;
      continue;
    }
    const feedback = task.status === "rework" ? reworkInstructionsByTaskId.get(task.id) : undefined;
    if (task.status === "rework" && !feedback) {
      await updateTask({ db, outputRef: "rework task has no QA instructions", status: "human_flagged", taskId: task.id, updatedAt: now });
      handled += 1;
      continue;
    }
    if (!(await claimTask({ db, status: task.status as "queued" | "rework", taskId: task.id, updatedAt: now }))) continue;

    try {
      const packet = await (deps.buildResearchPacket ?? buildBriefResearchPacket)({
        fetcher: deps.fetcher,
        lead,
        now,
      });
      if (packet.sources.length === 0) {
        throw new Error("No source evidence was available for company research");
      }
      let nextFeedback = feedback;
      let reworkCount = task.reworkCount;

      while (true) {
        const research = await callResearchWithValidationRetry({
          db,
          deps,
          feedback: nextFeedback,
          maxOutputTokens: workerOutputTokenCap(task.mandate, 900),
          packet,
          taskId: task.id,
        });
        const quality = evaluateOpportunityResearch({ research, sources: packet.sources });
        const review = researchReviewWithQualityGate({
          report: quality,
          review: await callManagerReviewWithValidationRetry({
            db,
            deps,
            input: {
              artifact: research,
              deterministicQuality: quality,
              lead: { id: lead.id },
              reworkCount,
              rubricId: "opportunity-research.rubric.v1",
              sourcePacket: packet.sources,
              taskType: "research",
            },
            maxOutputTokens: managerOutputTokenCap(task.mandate, 900),
            taskId: task.id,
          }),
        });

        if (review.verdict === "pass" && quality.passed) {
          await runInTransaction(db, async (tx) => {
            await tx.insert(notes).values([
              {
                leadId: lead.id,
                author: "agent",
                kind: "company_research",
                body: formatOpportunityResearch({ research, sources: packet.sources.map((source) => source.url) }),
              },
              {
                leadId: lead.id,
                author: "agent",
                kind: "research_quality",
                body: formatResearchQualityReport({
                  report: quality,
                  verdict: review.verdict,
                  fixInstructions: review.fix_instructions,
                }),
              },
            ]);
            await insertManagerReview({ db: tx, review, taskId: task.id });
            await updateTask({ db: tx, outputRef: `research:${lead.id}`, status: "approved", taskId: task.id, updatedAt: now });
          });
          researchedLeadIds.add(lead.id);
          break;
        }

        if (review.verdict === "rework" && reworkCount < 1) {
          reworkCount += 1;
          await runInTransaction(db, async (tx) => {
            await insertManagerReview({ db: tx, review, taskId: task.id });
            await updateTask({
              db: tx,
              outputRef: review.fix_instructions ?? "research QA requested rework",
              reworkCount,
              status: "rework",
              taskId: task.id,
              updatedAt: now,
            });
          });
          nextFeedback = review.fix_instructions ?? quality.required_changes.join(" ");
          continue;
        }

        const finalVerdict = review.verdict === "rework" ? "escalate" : review.verdict;
        const finalReview = finalVerdict === review.verdict ? review : { ...review, verdict: finalVerdict };
        const finalStatus = finalVerdict === "reject" ? "failed" : finalVerdict === "escalate" ? "escalated" : "human_flagged";
        await runInTransaction(db, async (tx) => {
          await tx.insert(notes).values({
            leadId: lead.id,
            author: "agent",
            kind: "research_quality",
            body: formatResearchQualityReport({
              report: quality,
              verdict: finalReview.verdict,
              fixInstructions: finalReview.fix_instructions,
            }),
          });
          await insertManagerReview({ db: tx, review: finalReview, taskId: task.id });
          await updateTask({
            db: tx,
            outputRef: finalReview.fix_instructions ?? finalReview.verdict,
            status: finalStatus,
            taskId: task.id,
            updatedAt: now,
          });
        });
        break;
      }
    } catch (error) {
      await updateTask({
        db,
        outputRef: errorOutputRef(error),
        status: "human_flagged",
        taskId: task.id,
        updatedAt: now,
      });
    }
    handled += 1;
  }

  return {
    itemsProcessed: handled,
    summary: handled === 0 ? "no queued research tasks" : `processed ${handled} research task${handled === 1 ? "" : "s"}`,
  };
}

export async function researchLeadsJob(
  db: Db,
  deps: ResearchLeadsJobDeps = {},
): Promise<ScheduledJobResult> {
  const queued = await enqueueRoutedTasks({
    db,
    allowedTypes: ["research"],
    limit: deps.maxTasks,
    now: deps.now,
  });
  const processed = await processQueuedResearchTasks(db, deps);
  return {
    itemsProcessed: queued.itemsProcessed + processed.itemsProcessed,
    summary: `${queued.summary}; ${processed.summary}`,
  };
}

type InboundTriageJobDeps = ManagerReviewDeps & {
  buildResearchPacket?: typeof buildBriefResearchPacket;
  callInboundModel?: (
    input: {
      intake: {
        id: string;
        rawBody: string;
        receivedAt: Date;
        senderEmail: string | null;
        senderName: string | null;
        subject: string;
      };
      lead: BriefResearchPacket["lead"];
      sources: BriefResearchPacket["sources"];
    },
    feedback?: string,
  ) => Promise<unknown>;
  fetcher?: typeof fetch;
  maxTasks?: number;
  now?: Date;
};

async function defaultCallInboundModel({
  db,
  feedback,
  fetcher,
  input,
  maxOutputTokens,
  taskId,
}: {
  db: Db;
  feedback?: string;
  fetcher?: typeof fetch;
  input: Parameters<NonNullable<InboundTriageJobDeps["callInboundModel"]>>[0];
  maxOutputTokens: number;
  taskId: string;
}): Promise<unknown> {
  const runtime = await configuredLlmRuntime("worker");
  const result = await callLlmWithUsage({
    ...llmRuntimeInput(runtime),
    fetcher,
    model: runtime.model,
    job: "inbound-triage",
    tier: "worker",
    maxOutputTokens,
    messages: [
      { role: "system", content: await loadPrompt("inbound-triage.md") },
      {
        role: "user",
        content: JSON.stringify({
          ...input,
          feedback: feedback ?? null,
          source_index: input.sources.map((source, index) => ({
            id: `S${index + 1}`,
            kind: source.kind,
            snippet: source.snippet,
            url: source.url,
          })),
        }),
      },
    ],
    recordRun: (record) => recordAgentRun(db, record, { leadId: input.lead.id, taskId }),
  });
  return result.content;
}

async function callInboundWithValidationRetry({
  db,
  deps,
  feedback,
  input,
  maxOutputTokens,
  taskId,
}: {
  db: Db;
  deps: InboundTriageJobDeps;
  feedback?: string;
  input: Parameters<NonNullable<InboundTriageJobDeps["callInboundModel"]>>[0];
  maxOutputTokens: number;
  taskId: string;
}): Promise<InboundTriage> {
  const callInboundModel =
    deps.callInboundModel ??
    ((modelInput: Parameters<NonNullable<InboundTriageJobDeps["callInboundModel"]>>[0], modelFeedback?: string) =>
      defaultCallInboundModel({
        db,
        feedback: modelFeedback,
        fetcher: deps.fetcher,
        input: modelInput,
        maxOutputTokens,
        taskId,
      }));
  const initialOutput = await callInboundModel(input, feedback);

  try {
    return parseInboundTriage(
      typeof initialOutput === "string" ? parseJsonModelContent(initialOutput) : initialOutput,
    );
  } catch (validationError) {
    const retryOutput = await callInboundModel(
      input,
      [feedback, errorOutputRef(validationError)].filter(Boolean).join("\n\n"),
    );
    return parseInboundTriage(
      typeof retryOutput === "string" ? parseJsonModelContent(retryOutput) : retryOutput,
    );
  }
}

function inboundReviewWithQualityGate({
  report,
  review,
}: {
  report: InboundQualityReport;
  review: ManagerReview;
}): ManagerReview {
  const deterministicQuality = {
    pass: report.passed,
    reason: `Deterministic inbound score: ${report.score}/100. ${report.required_changes.join(" ") || "All required checks passed."}`,
  };

  if (report.passed || review.verdict !== "pass") {
    return {
      ...review,
      rubric_scores: { ...review.rubric_scores, deterministic_quality: deterministicQuality },
    };
  }

  return {
    verdict: "rework",
    rubric_scores: { ...review.rubric_scores, deterministic_quality: deterministicQuality },
    fix_instructions: report.required_changes.join(" "),
  };
}

async function processQueuedInboundTriageTasks(
  db: Db,
  deps: InboundTriageJobDeps = {},
): Promise<ScheduledJobResult> {
  const now = deps.now ?? new Date();
  const [taskRows, leadRows, intakeRows, reviewRows] = await Promise.all([
    db
      .select({
        id: tasks.id,
        leadId: tasks.leadId,
        mandate: tasks.mandate,
        reworkCount: tasks.reworkCount,
        status: tasks.status,
        type: tasks.type,
      })
      .from(tasks),
    db
      .select({
        id: leads.id,
        company: leads.company,
        companyDomain: leads.companyDomain,
        contactEmail: leads.contactEmail,
        contactLinkedinUrl: leads.contactLinkedinUrl,
        contactName: leads.contactName,
        contactRole: leads.contactRole,
        contactXHandle: leads.contactXHandle,
        roleTitle: leads.roleTitle,
        source: leads.source,
        sourceRef: leads.sourceRef,
        sourceUrl: leads.sourceUrl,
      })
      .from(leads),
    db
      .select({
        id: inboundIntakes.id,
        leadId: inboundIntakes.leadId,
        rawBody: inboundIntakes.rawBody,
        receivedAt: inboundIntakes.receivedAt,
        senderEmail: inboundIntakes.senderEmail,
        senderName: inboundIntakes.senderName,
        status: inboundIntakes.status,
        subject: inboundIntakes.subject,
      })
      .from(inboundIntakes),
    db
      .select({ fixInstructions: reviews.fixInstructions, taskId: reviews.taskId, verdict: reviews.verdict })
      .from(reviews),
  ]);
  const leadById = new Map(leadRows.map((lead) => [lead.id, lead]));
  const intakeById = new Map(intakeRows.map((intake) => [intake.id, intake]));
  const reworkInstructionsByTaskId = new Map(
    reviewRows
      .filter((review) => review.verdict === "rework" && Boolean(review.fixInstructions))
      .map((review) => [review.taskId, review.fixInstructions as string]),
  );
  let handled = 0;

  for (const task of taskRows) {
    if (deps.maxTasks !== undefined && handled >= deps.maxTasks) break;
    if (
      (task.status !== "queued" && task.status !== "rework") ||
      task.type !== "inbound_triage" ||
      task.leadId === null
    ) {
      continue;
    }
    const intakeId = task.mandate.inputRefs[0];
    const intake = intakeId ? intakeById.get(intakeId) : undefined;
    const lead = leadById.get(task.leadId);

    if (!lead || !intake) {
      await updateTask({ db, outputRef: "inbound intake or lead not found", status: "failed", taskId: task.id, updatedAt: now });
      handled += 1;
      continue;
    }
    if (intake.status !== "new") {
      await updateTask({ db, outputRef: `inbound:${intake.id}`, status: "resolved", taskId: task.id, updatedAt: now });
      handled += 1;
      continue;
    }
    const feedback = task.status === "rework" ? reworkInstructionsByTaskId.get(task.id) : undefined;
    if (task.status === "rework" && !feedback) {
      await updateTask({ db, outputRef: "rework task has no QA instructions", status: "human_flagged", taskId: task.id, updatedAt: now });
      handled += 1;
      continue;
    }
    if (!(await claimTask({ db, status: task.status as "queued" | "rework", taskId: task.id, updatedAt: now }))) continue;

    try {
      const packet = await (deps.buildResearchPacket ?? buildBriefResearchPacket)({
        fetcher: deps.fetcher,
        lead,
        now,
      });
      const input = {
        intake: {
          id: intake.id,
          rawBody: intake.rawBody,
          receivedAt: intake.receivedAt,
          senderEmail: intake.senderEmail,
          senderName: intake.senderName,
          subject: intake.subject,
        },
        lead: packet.lead,
        sources: packet.sources,
      };
      let nextFeedback = feedback;
      let reworkCount = task.reworkCount;

      while (true) {
        const triage = await callInboundWithValidationRetry({
          db,
          deps,
          feedback: nextFeedback,
          input,
          maxOutputTokens: workerOutputTokenCap(task.mandate, 1_000),
          taskId: task.id,
        });
        const quality = evaluateInboundTriage({
          messageBody: intake.rawBody,
          sources: packet.sources,
          triage,
        });
        const review = inboundReviewWithQualityGate({
          report: quality,
          review: await callManagerReviewWithValidationRetry({
            db,
            deps,
            input: {
              artifact: triage,
              deterministicQuality: quality,
              lead: { id: lead.id },
              reworkCount,
              rubricId: "inbound-triage.rubric.v1",
              sourcePacket: packet.sources,
              taskType: "inbound_triage",
            },
            maxOutputTokens: managerOutputTokenCap(task.mandate, 1_000),
            taskId: task.id,
          }),
        });

        if (review.verdict === "pass" && quality.passed) {
          await runInTransaction(db, async (tx) => {
            await tx.update(inboundIntakes).set({
              kind: triage.kind,
              managerVerdict: review.verdict,
              qualityScore: quality.score,
              status: "ready",
              triage,
              triagedAt: now,
              updatedAt: now,
            }).where(eq(inboundIntakes.id, intake.id));
            await tx.insert(notes).values([
              { leadId: lead.id, author: "agent", kind: "inbound_packet", body: formatInboundTriage({ sources: packet.sources, triage }) },
              { leadId: lead.id, author: "agent", kind: "inbound_response", body: formatInboundResponse(triage) },
              { leadId: lead.id, author: "agent", kind: "inbound_quality", body: formatInboundQualityReport({ report: quality, verdict: review.verdict, fixInstructions: review.fix_instructions }) },
            ]);
            await insertManagerReview({ db: tx, review, taskId: task.id });
            await updateTask({ db: tx, outputRef: `inbound:${intake.id}`, status: "approved", taskId: task.id, updatedAt: now });
          });
          break;
        }

        if (review.verdict === "rework" && reworkCount < 1) {
          reworkCount += 1;
          await runInTransaction(db, async (tx) => {
            await insertManagerReview({ db: tx, review, taskId: task.id });
            await updateTask({ db: tx, outputRef: review.fix_instructions ?? "inbound QA requested rework", reworkCount, status: "rework", taskId: task.id, updatedAt: now });
          });
          nextFeedback = review.fix_instructions ?? quality.required_changes.join(" ");
          continue;
        }

        const finalVerdict = review.verdict === "rework" ? "escalate" : review.verdict;
        const finalReview = finalVerdict === review.verdict ? review : { ...review, verdict: finalVerdict };
        const finalStatus = finalVerdict === "reject" ? "failed" : finalVerdict === "escalate" ? "escalated" : "human_flagged";
        await runInTransaction(db, async (tx) => {
          await tx.update(inboundIntakes).set({ managerVerdict: finalReview.verdict, qualityScore: quality.score, status: "waiting", updatedAt: now }).where(eq(inboundIntakes.id, intake.id));
          await tx.insert(notes).values({ leadId: lead.id, author: "agent", kind: "inbound_quality", body: formatInboundQualityReport({ report: quality, verdict: finalReview.verdict, fixInstructions: finalReview.fix_instructions }) });
          await insertManagerReview({ db: tx, review: finalReview, taskId: task.id });
          await updateTask({ db: tx, outputRef: finalReview.fix_instructions ?? finalReview.verdict, status: finalStatus, taskId: task.id, updatedAt: now });
        });
        break;
      }
    } catch (error) {
      await updateTask({ db, outputRef: errorOutputRef(error), status: "human_flagged", taskId: task.id, updatedAt: now });
    }
    handled += 1;
  }

  return {
    itemsProcessed: handled,
    summary: handled === 0 ? "no inbound messages waiting for triage" : `prepared ${handled} inbound message${handled === 1 ? "" : "s"}`,
  };
}

export async function triageInboundJob(
  db: Db,
  deps: InboundTriageJobDeps = {},
): Promise<ScheduledJobResult> {
  return processQueuedInboundTriageTasks(db, deps);
}

type IcpEvaluationJobDeps = ManagerReviewDeps & {
  callIcpEvaluator?: (
    input: {
      lead: {
        company: string;
        contactName: string | null;
        contactRole: string | null;
        id: string;
        roleTitle: string;
      };
      profile: IcpProfileSnapshot;
      sources: IcpEvidenceSource[];
    },
    feedback?: string,
  ) => Promise<unknown>;
  maxTasks?: number;
  now?: Date;
};

async function defaultCallIcpEvaluator({
  db,
  fetcher,
  feedback,
  input,
  maxOutputTokens,
  taskId,
}: {
  db: Db;
  fetcher?: typeof fetch;
  feedback?: string;
  input: Parameters<NonNullable<IcpEvaluationJobDeps["callIcpEvaluator"]>>[0];
  maxOutputTokens: number;
  taskId: string;
}): Promise<unknown> {
  const runtime = await configuredLlmRuntime("worker");
  const result = await callLlmWithUsage({
    ...llmRuntimeInput(runtime),
    fetcher,
    job: "icp-evaluate",
    maxOutputTokens,
    messages: [
      { role: "system", content: await loadPrompt("icp-evaluator.md") },
      {
        role: "user",
        content: JSON.stringify({
          feedback: feedback ?? null,
          how_i_help: input.profile.solutionsText,
          ideal_customer: input.profile.profileText,
          lead: input.lead,
          problems_i_solve: input.profile.problemsText,
          proof_i_can_show: input.profile.proofText,
          sources: input.sources,
        }),
      },
    ],
    model: runtime.model,
    recordRun: (record) => recordAgentRun(db, record, { leadId: input.lead.id, taskId }),
    tier: "worker",
  });
  return result.content;
}

async function callIcpEvaluatorWithValidationRetry({
  db,
  deps,
  feedback,
  input,
  maxOutputTokens,
  taskId,
}: {
  db: Db;
  deps: IcpEvaluationJobDeps;
  feedback?: string;
  input: Parameters<NonNullable<IcpEvaluationJobDeps["callIcpEvaluator"]>>[0];
  maxOutputTokens: number;
  taskId: string;
}): Promise<IcpEvaluation> {
  const callIcpEvaluator =
    deps.callIcpEvaluator ??
    ((evaluatorInput: Parameters<NonNullable<IcpEvaluationJobDeps["callIcpEvaluator"]>>[0], evaluatorFeedback?: string) =>
      defaultCallIcpEvaluator({
        db,
        fetcher: deps.fetcher,
        feedback: evaluatorFeedback,
        input: evaluatorInput,
        maxOutputTokens,
        taskId,
      }));
  const output = await callIcpEvaluator(input, feedback);

  try {
    return parseIcpEvaluation(typeof output === "string" ? parseJsonModelContent(output) : output);
  } catch (validationError) {
    const retryOutput = await callIcpEvaluator(
      input,
      [feedback, errorOutputRef(validationError)].filter(Boolean).join("\n\n"),
    );
    return parseIcpEvaluation(
      typeof retryOutput === "string" ? parseJsonModelContent(retryOutput) : retryOutput,
    );
  }
}

function icpReviewWithQualityGate({
  report,
  review,
}: {
  report: IcpQualityReport;
  review: ManagerReview;
}): ManagerReview {
  if (report.passed || review.verdict !== "pass") return review;

  return {
    fix_instructions: report.required_changes.join(" "),
    rubric_scores: {
      ...review.rubric_scores,
      deterministic_quality: {
        pass: false,
        reason: `ICP deterministic quality ${report.score}/100.`,
      },
    },
    verdict: "rework",
  };
}

function icpLeadEvidence(lead: {
  company: string;
  compNote: string | null;
  contactEmail: string | null;
  contactName: string | null;
  contactRole: string | null;
  roleTitle: string;
  sourceRef: string;
  sourceUrl: string;
}): IcpEvidenceSource {
  return {
    body: [
      `Company: ${lead.company}`,
      `Opportunity: ${lead.roleTitle}`,
      lead.compNote ? `Context: ${lead.compNote}` : null,
      lead.contactName ? `Person: ${lead.contactName}` : null,
      lead.contactRole ? `Role: ${lead.contactRole}` : null,
      lead.contactEmail ? `Email: ${lead.contactEmail}` : null,
      `Source: ${lead.sourceUrl}`,
      `Reference: ${lead.sourceRef}`,
    ]
      .filter(Boolean)
      .join("\n"),
    id: "L1",
    label: "Lead record",
  };
}

async function processQueuedIcpEvaluationTasks(
  db: Db,
  deps: IcpEvaluationJobDeps = {},
): Promise<ScheduledJobResult> {
  const now = deps.now ?? new Date();
  const [taskRows, leadRows, profileRows, noteRows, reviewRows] = await Promise.all([
    db
      .select({
        id: tasks.id,
        leadId: tasks.leadId,
        mandate: tasks.mandate,
        reworkCount: tasks.reworkCount,
        status: tasks.status,
        type: tasks.type,
      })
      .from(tasks),
    db
      .select({
        company: leads.company,
        compNote: leads.compNote,
        contactEmail: leads.contactEmail,
        contactName: leads.contactName,
        contactRole: leads.contactRole,
        id: leads.id,
        roleTitle: leads.roleTitle,
        sourceRef: leads.sourceRef,
        sourceUrl: leads.sourceUrl,
      })
      .from(leads),
    db
      .select({
        id: icpProfiles.id,
        isActive: icpProfiles.isActive,
        name: icpProfiles.name,
        problemsText: icpProfiles.problemsText,
        profileText: icpProfiles.profileText,
        proofText: icpProfiles.proofText,
        solutionsText: icpProfiles.solutionsText,
      })
      .from(icpProfiles),
    db
      .select({ body: notes.body, createdAt: notes.createdAt, kind: notes.kind, leadId: notes.leadId })
      .from(notes),
    db
      .select({ fixInstructions: reviews.fixInstructions, taskId: reviews.taskId, verdict: reviews.verdict })
      .from(reviews),
  ]);
  const leadById = new Map(leadRows.map((lead) => [lead.id, lead]));
  const profileById = new Map(profileRows.map((profile) => [profile.id, profile]));
  const researchByLeadId = new Map(
    noteRows
      .filter((note) => note.kind === "company_research")
      .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())
      .map((note) => [note.leadId, note.body]),
  );
  const reworkInstructionsByTaskId = new Map(
    reviewRows
      .filter((review) => review.verdict === "rework" && Boolean(review.fixInstructions))
      .map((review) => [review.taskId, review.fixInstructions as string]),
  );
  let handled = 0;

  for (const task of taskRows) {
    if (deps.maxTasks !== undefined && handled >= deps.maxTasks) break;
    if (
      (task.status !== "queued" && task.status !== "rework") ||
      task.type !== "icp_evaluate" ||
      task.leadId === null
    ) {
      continue;
    }
    const profileId = task.mandate.inputRefs[0];
    const lead = leadById.get(task.leadId);
    const profile = profileId ? profileById.get(profileId) : undefined;

    if (!lead || !profile || !profile.isActive) {
      await updateTask({
        db,
        outputRef: "saved ideal customer profile or lead not found",
        status: "failed",
        taskId: task.id,
        updatedAt: now,
      });
      handled += 1;
      continue;
    }

    const feedback = task.status === "rework" ? reworkInstructionsByTaskId.get(task.id) : undefined;
    if (task.status === "rework" && !feedback) {
      await updateTask({
        db,
        outputRef: "ICP rework task has no QA instructions",
        status: "human_flagged",
        taskId: task.id,
        updatedAt: now,
      });
      handled += 1;
      continue;
    }
    if (!(await claimTask({ db, status: task.status as "queued" | "rework", taskId: task.id, updatedAt: now }))) continue;

    const profileSnapshot: IcpProfileSnapshot = {
      name: profile.name,
      problemsText: profile.problemsText,
      profileText: profile.profileText,
      proofText: profile.proofText,
      solutionsText: profile.solutionsText,
    };
    const sources: IcpEvidenceSource[] = [icpLeadEvidence(lead)];
    const research = researchByLeadId.get(lead.id);
    if (research) sources.push({ body: research, id: "R1", label: "Saved company research" });
    const input = {
      lead: {
        company: lead.company,
        contactName: lead.contactName,
        contactRole: lead.contactRole,
        id: lead.id,
        roleTitle: lead.roleTitle,
      },
      profile: profileSnapshot,
      sources,
    };

    try {
      let nextFeedback = feedback;
      let reworkCount = task.reworkCount;

      while (true) {
        const evaluation = await callIcpEvaluatorWithValidationRetry({
          db,
          deps,
          feedback: nextFeedback,
          input,
          maxOutputTokens: workerOutputTokenCap(task.mandate, 750),
          taskId: task.id,
        });
        const quality = evaluateIcpEvaluation({ evaluation, profile: profileSnapshot, sources });
        const review = icpReviewWithQualityGate({
          report: quality,
          review: await callManagerReviewWithValidationRetry({
            db,
            deps,
            input: {
              artifact: { evaluation, profile: profileSnapshot, sources },
              deterministicQuality: quality,
              lead: { id: lead.id },
              reworkCount,
              rubricId: "icp-evaluation.rubric.v1",
              taskType: "icp_evaluate",
            },
            maxOutputTokens: managerOutputTokenCap(task.mandate, 700),
            taskId: task.id,
          }),
        });

        if (review.verdict === "pass" && quality.passed) {
          await runInTransaction(db, async (tx) => {
            await tx.insert(icpEvaluations).values({
              evaluatedAt: now,
              evaluation,
              leadId: lead.id,
              managerVerdict: review.verdict,
              profileId: profile.id,
              profileSnapshot,
              qualityScore: quality.score,
            });
            await insertManagerReview({ db: tx, review, taskId: task.id });
            await updateTask({
              db: tx,
              outputRef: `icp-evaluation:${lead.id}`,
              status: "approved",
              taskId: task.id,
              updatedAt: now,
            });
          });
          break;
        }

        if (review.verdict === "rework" && reworkCount < 1) {
          reworkCount += 1;
          await runInTransaction(db, async (tx) => {
            await insertManagerReview({ db: tx, review, taskId: task.id });
            await updateTask({
              db: tx,
              outputRef: review.fix_instructions ?? "ICP evaluation needs rework",
              reworkCount,
              status: "rework",
              taskId: task.id,
              updatedAt: now,
            });
          });
          nextFeedback = review.fix_instructions ?? quality.required_changes.join(" ");
          continue;
        }

        const finalVerdict = review.verdict === "rework" ? "escalate" : review.verdict;
        const finalReview = finalVerdict === review.verdict ? review : { ...review, verdict: finalVerdict };
        const finalStatus =
          finalVerdict === "reject"
            ? "failed"
            : finalVerdict === "escalate"
              ? "escalated"
              : "human_flagged";
        await runInTransaction(db, async (tx) => {
          await insertManagerReview({ db: tx, review: finalReview, taskId: task.id });
          await updateTask({
            db: tx,
            outputRef: finalReview.fix_instructions ?? finalReview.verdict,
            status: finalStatus,
            taskId: task.id,
            updatedAt: now,
          });
        });
        break;
      }
    } catch (error) {
      await updateTask({
        db,
        outputRef: errorOutputRef(error),
        status: "human_flagged",
        taskId: task.id,
        updatedAt: now,
      });
    }
    handled += 1;
  }

  return {
    itemsProcessed: handled,
    summary: handled === 0 ? "no saved leads waiting for ICP evaluation" : `evaluated ${handled} lead${handled === 1 ? "" : "s"} against your ideal customer`,
  };
}

export async function evaluateIcpJob(
  db: Db,
  deps: IcpEvaluationJobDeps = {},
): Promise<ScheduledJobResult> {
  return processQueuedIcpEvaluationTasks(db, deps);
}

type AftercarePlanLeadRow = {
  company: string;
  contactName: string | null;
  contactRole: string | null;
  id: string;
  roleTitle: string;
  stage: LeadPipelineState["stage"];
  stageChangedAt: Date;
};

type AftercareModelInput = {
  companyResearch: string | null;
  feedback?: string;
  lead: AftercarePlanLeadRow;
};

type AftercareLeadsJobDeps = ManagerReviewDeps & {
  callAftercareModel?: (input: AftercareModelInput) => Promise<unknown>;
  maxTasks?: number;
  now?: Date;
};

function aftercareReviewWithQualityGate({
  report,
  review,
}: {
  report: AftercareQualityReport;
  review: ManagerReview;
}): ManagerReview {
  const deterministicScore = {
    pass: report.passed,
    reason: `Deterministic relationship-plan score: ${report.score}/100. ${report.requiredChanges.join(" ") || "All required checks passed."}`,
  };

  if (report.passed || review.verdict !== "pass") {
    return {
      ...review,
      rubric_scores: { ...review.rubric_scores, deterministic_quality: deterministicScore },
    };
  }

  return {
    verdict: "rework",
    rubric_scores: { ...review.rubric_scores, deterministic_quality: deterministicScore },
    fix_instructions: report.requiredChanges.join(" "),
  };
}

async function defaultCallAftercareModel({
  db,
  fetcher,
  input,
  maxOutputTokens,
  taskId,
}: {
  db: Db;
  fetcher?: typeof fetch;
  input: AftercareModelInput;
  maxOutputTokens: number;
  taskId: string;
}): Promise<unknown> {
  const runtime = await configuredLlmRuntime("worker");
  const result = await callLlmWithUsage({
    ...llmRuntimeInput(runtime),
    model: runtime.model,
    job: "aftercare",
    tier: "worker",
    maxOutputTokens,
    messages: [
      { role: "system", content: await loadPrompt("aftercare.md") },
      { role: "user", content: JSON.stringify(input) },
    ],
    fetcher,
    recordRun: (record) => recordAgentRun(db, record, { leadId: input.lead.id, taskId }),
  });

  return result.content;
}

async function callAftercareWithValidationRetry({
  db,
  deps,
  input,
  maxOutputTokens,
  taskId,
}: {
  db: Db;
  deps: AftercareLeadsJobDeps;
  input: AftercareModelInput;
  maxOutputTokens: number;
  taskId: string;
}): Promise<AftercarePlan> {
  const callAftercareModel = deps.callAftercareModel ?? ((modelInput: AftercareModelInput) =>
    defaultCallAftercareModel({
      db,
      fetcher: deps.fetcher,
      input: modelInput,
      maxOutputTokens,
      taskId,
    }));
  const initialOutput = await callAftercareModel(input);

  try {
    return parseAftercarePlan(initialOutput);
  } catch (validationError) {
    const retryOutput = await callAftercareModel({
      ...input,
      feedback: [input.feedback, errorOutputRef(validationError)].filter(Boolean).join("\n\n"),
    });
    return parseAftercarePlan(retryOutput);
  }
}

async function processQueuedAftercareTasks(
  db: Db,
  deps: AftercareLeadsJobDeps = {},
): Promise<ScheduledJobResult> {
  const now = deps.now ?? new Date();
  const [taskRows, leadRows, noteRows, milestoneRows, reviewRows] = await Promise.all([
    db
      .select({
        id: tasks.id,
        leadId: tasks.leadId,
        mandate: tasks.mandate,
        reworkCount: tasks.reworkCount,
        status: tasks.status,
        type: tasks.type,
      })
      .from(tasks),
    db
      .select({
        id: leads.id,
        company: leads.company,
        contactName: leads.contactName,
        contactRole: leads.contactRole,
        roleTitle: leads.roleTitle,
        stage: leads.stage,
        stageChangedAt: leads.stageChangedAt,
      })
      .from(leads),
    db
      .select({ author: notes.author, body: notes.body, kind: notes.kind, leadId: notes.leadId })
      .from(notes),
    db.select({ leadId: relationshipMilestones.leadId }).from(relationshipMilestones),
    db
      .select({ fixInstructions: reviews.fixInstructions, taskId: reviews.taskId, verdict: reviews.verdict })
      .from(reviews),
  ]);
  const leadById = new Map(leadRows.map((lead) => [lead.id, lead]));
  const relationshipPlanLeadIds = new Set(milestoneRows.map((milestone) => milestone.leadId));
  const researchByLeadId = new Map(
    noteRows
      .filter((note) => note.author === "agent" && note.kind === "company_research")
      .map((note) => [note.leadId, note.body]),
  );
  const reworkInstructionsByTaskId = new Map(
    reviewRows
      .filter((review) => review.verdict === "rework" && Boolean(review.fixInstructions))
      .map((review) => [review.taskId, review.fixInstructions as string]),
  );
  let handled = 0;

  for (const task of taskRows) {
    if (deps.maxTasks !== undefined && handled >= deps.maxTasks) break;
    if ((task.status !== "queued" && task.status !== "rework") || task.type !== "aftercare" || task.leadId === null) continue;
    const lead = leadById.get(task.leadId);
    if (!lead) {
      await updateTask({ db, outputRef: "lead not found", status: "failed", taskId: task.id, updatedAt: now });
      handled += 1;
      continue;
    }
    if (lead.stage !== "closed_won" || relationshipPlanLeadIds.has(lead.id)) {
      await updateTask({ db, outputRef: `aftercare:${lead.id}`, status: "resolved", taskId: task.id, updatedAt: now });
      handled += 1;
      continue;
    }
    const feedback = task.status === "rework" ? reworkInstructionsByTaskId.get(task.id) : undefined;
    if (task.status === "rework" && !feedback) {
      await updateTask({ db, outputRef: "rework task has no QA instructions", status: "human_flagged", taskId: task.id, updatedAt: now });
      handled += 1;
      continue;
    }
    if (!(await claimTask({ db, status: task.status as "queued" | "rework", taskId: task.id, updatedAt: now }))) continue;

    try {
      let nextFeedback = feedback;
      let reworkCount = task.reworkCount;

      while (true) {
        const plan = await callAftercareWithValidationRetry({
          db,
          deps,
          input: { companyResearch: researchByLeadId.get(lead.id) ?? null, feedback: nextFeedback, lead },
          maxOutputTokens: workerOutputTokenCap(task.mandate, 800),
          taskId: task.id,
        });
        const quality = evaluateAftercarePlan(plan);
        const review = aftercareReviewWithQualityGate({
          report: quality,
          review: await callManagerReviewWithValidationRetry({
            db,
            deps,
            input: {
              artifact: plan,
              deterministicQuality: quality,
              lead: { id: lead.id },
              reworkCount,
              rubricId: "aftercare.rubric.v2",
              taskType: "aftercare",
            },
            maxOutputTokens: managerOutputTokenCap(task.mandate, 750),
            taskId: task.id,
          }),
        });

        if (review.verdict === "pass" && quality.passed) {
          const relationshipTarget = lead.contactName ?? lead.contactRole ?? "Hiring team";
          await runInTransaction(db, async (tx) => {
            await tx.insert(relationshipMilestones).values(
              plan.milestones.map((milestone) => ({
                dayOffset: milestone.day_offset,
                dueDate: new Date(`${relationshipDueDate({ acceptedAt: lead.stageChangedAt, dayOffset: milestone.day_offset })}T00:00:00.000Z`),
                evidenceToRecord: milestone.evidence_to_record,
                leadId: lead.id,
                nextAction: milestone.next_action,
                relationshipTarget,
                sourceTaskId: task.id,
                successCriteria: milestone.success_criteria,
                title: milestone.title,
              })),
            );
            await tx.insert(notes).values({
              leadId: lead.id,
              author: "agent",
              kind: "aftercare",
              body: `${formatAftercarePlan(plan)}\n\n${formatAftercareQualityReport({ report: quality, verdict: review.verdict, fixInstructions: review.fix_instructions })}`,
            });
            await insertManagerReview({ db: tx, review, taskId: task.id });
            await updateTask({ db: tx, outputRef: `aftercare:${lead.id}`, status: "approved", taskId: task.id, updatedAt: now });
          });
          relationshipPlanLeadIds.add(lead.id);
          break;
        }

        if (review.verdict === "rework" && reworkCount < 1) {
          reworkCount += 1;
          await runInTransaction(db, async (tx) => {
            await insertManagerReview({ db: tx, review, taskId: task.id });
            await updateTask({
              db: tx,
              outputRef: review.fix_instructions ?? "relationship-plan QA requested rework",
              reworkCount,
              status: "rework",
              taskId: task.id,
              updatedAt: now,
            });
          });
          nextFeedback = review.fix_instructions ?? quality.requiredChanges.join(" ");
          continue;
        }

        const finalVerdict = review.verdict === "rework" ? "escalate" : review.verdict;
        const finalReview = finalVerdict === review.verdict ? review : { ...review, verdict: finalVerdict };
        const finalStatus = finalVerdict === "reject" ? "failed" : finalVerdict === "escalate" ? "escalated" : "human_flagged";
        await runInTransaction(db, async (tx) => {
          await tx.insert(notes).values({
            leadId: lead.id,
            author: "agent",
            kind: "aftercare",
            body: formatAftercareQualityReport({ report: quality, verdict: finalReview.verdict, fixInstructions: finalReview.fix_instructions }),
          });
          await insertManagerReview({ db: tx, review: finalReview, taskId: task.id });
          await updateTask({
            db: tx,
            outputRef: finalReview.fix_instructions ?? finalReview.verdict,
            status: finalStatus,
            taskId: task.id,
            updatedAt: now,
          });
        });
        break;
      }
    } catch (error) {
      await updateTask({ db, outputRef: errorOutputRef(error), status: "human_flagged", taskId: task.id, updatedAt: now });
    }
    handled += 1;
  }

  return {
    itemsProcessed: handled,
    summary: handled === 0 ? "no queued relationship plans" : `processed ${handled} relationship plan${handled === 1 ? "" : "s"}`,
  };
}

export async function aftercareLeadsJob(
  db: Db,
  deps: AftercareLeadsJobDeps = {},
): Promise<ScheduledJobResult> {
  const queued = await enqueueRoutedTasks({ db, allowedTypes: ["aftercare"], limit: deps.maxTasks, now: deps.now });
  const processed = await processQueuedAftercareTasks(db, deps);
  return { itemsProcessed: queued.itemsProcessed + processed.itemsProcessed, summary: `${queued.summary}; ${processed.summary}` };
}

export const jobHandlers: Record<KnownJob, JobHandler> = {
  "triage-inbound": (db) => triageInboundJob(db),
  "evaluate-icp": (db) => evaluateIcpJob(db),
  "research-leads": (db) => researchLeadsJob(db),
  "ingest-hn": (db) => ingestHnLeads(db),
  "scan-gmail": (db) => scanGmailInbox(db),
  "score-leads": (db) => scoreLeadsJob(db),
  "cadence-tick": (db) => cadenceTickJob(db),
  "build-briefs": (db) => buildBriefsJob(db),
  "aftercare": (db) => aftercareLeadsJob(db),
  "daily-digest": (db) => dailyDigestJob(db),
  "weekly-review": async (db) => {
    return weeklyReviewJob(db);
  },
  "golden-eval": async (db) => {
    const queued = await enqueueSystemTask({
      db,
      type: "golden_eval",
      assignedTier: "worker",
      priority: 40,
      objective: "Run golden evaluation fixtures against current prompts",
      outputSchemaId: "golden-eval.v1",
      rubricId: "golden-eval.rubric.v1",
      tokenBudget: 1800,
      now: new Date(),
    });
    if (queued.itemsProcessed === 0 && queued.summary !== "active golden_eval task already queued") {
      return queued;
    }
    const processed = await processSystemTask(db, "golden_eval");
    return { itemsProcessed: queued.itemsProcessed + processed.itemsProcessed, summary: `${queued.summary}; ${processed.summary}` };
  },
};

export function isKnownJob(job: string): job is KnownJob {
  return (KNOWN_JOBS as readonly string[]).includes(job);
}

export function isValidCronSecret(secret: string | undefined): secret is string {
  return typeof secret === "string" && secret.trim().length >= 32;
}

export function hasValidCronAuthorization(
  authorizationHeader: string | null,
  cronSecret: string | undefined
): boolean {
  if (!isValidCronSecret(cronSecret)) {
    return false;
  }

  if (!authorizationHeader?.startsWith("Bearer ")) {
    return false;
  }

  const provided = authorizationHeader.slice("Bearer ".length).trim();
  if (provided.length < 32) {
    return false;
  }

  const expected = cronSecret.trim();
  if (provided.length !== expected.length) {
    return false;
  }

  return timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
}
