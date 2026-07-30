import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { briefs, drafts, events, inboundIntakes, leads, tasks, touches } from "@/db/schema";

type Snapshot<T> = T & { unavailableReason?: string };

function unavailable<T extends object>(rows: T, error: unknown): Snapshot<T> {
  return {
    ...rows,
    unavailableReason: error instanceof Error ? error.message : "Workspace data is unavailable.",
  };
}

export function workspaceDate(value: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(value);
}

export async function getApplicationsSnapshot(): Promise<Snapshot<{
  applications: Array<{
    appliedViaPortal: boolean;
    company: string;
    createdAt: Date;
    id: string;
    roleTitle: string;
    stage: string;
  }>;
}>> {
  if (!process.env.DATABASE_URL) return { applications: [], unavailableReason: "Database is not configured." };

  try {
    const applications = await getDb()
      .select({
        appliedViaPortal: leads.appliedViaPortal,
        company: leads.company,
        createdAt: leads.createdAt,
        id: leads.id,
        roleTitle: leads.roleTitle,
        stage: leads.stage,
      })
      .from(leads)
      .orderBy(desc(leads.updatedAt));
    return { applications };
  } catch (error) {
    return unavailable({ applications: [] }, error);
  }
}

export async function getContactsSnapshot(): Promise<Snapshot<{
  contacts: Array<{
    company: string;
    contactEmail: string | null;
    contactName: string | null;
    contactRole: string | null;
    contactXHandle: string | null;
    id: string;
    roleTitle: string;
  }>;
}>> {
  if (!process.env.DATABASE_URL) return { contacts: [], unavailableReason: "Database is not configured." };

  try {
    const rows = await getDb()
      .select({
        company: leads.company,
        contactEmail: leads.contactEmail,
        contactName: leads.contactName,
        contactRole: leads.contactRole,
        contactXHandle: leads.contactXHandle,
        id: leads.id,
        roleTitle: leads.roleTitle,
      })
      .from(leads)
      .orderBy(desc(leads.updatedAt));
    return {
      contacts: rows.filter((row) =>
        Boolean(row.contactName || row.contactEmail || row.contactXHandle),
      ),
    };
  } catch (error) {
    return unavailable({ contacts: [] }, error);
  }
}

export async function getDocumentsSnapshot(): Promise<Snapshot<{
  documents: Array<{
    company: string;
    id: string;
    kind: "Brief" | "Draft";
    leadId: string;
    roleTitle: string;
    status: string;
    updatedAt: Date;
  }>;
}>> {
  if (!process.env.DATABASE_URL) return { documents: [], unavailableReason: "Database is not configured." };

  try {
    const [briefRows, draftRows] = await Promise.all([
      getDb()
        .select({
          company: leads.company,
          id: briefs.id,
          leadId: leads.id,
          roleTitle: leads.roleTitle,
          stale: briefs.stale,
          updatedAt: briefs.updatedAt,
        })
        .from(briefs)
        .innerJoin(leads, eq(briefs.leadId, leads.id)),
      getDb()
        .select({
          company: leads.company,
          id: drafts.id,
          leadId: leads.id,
          roleTitle: leads.roleTitle,
          status: drafts.status,
          updatedAt: drafts.updatedAt,
        })
        .from(drafts)
        .innerJoin(leads, eq(drafts.leadId, leads.id)),
    ]);
    const documents = [
      ...briefRows.map((row) => ({
        company: row.company,
        id: `brief:${row.id}`,
        kind: "Brief" as const,
        leadId: row.leadId,
        roleTitle: row.roleTitle,
        status: row.stale ? "Needs refresh" : "Current",
        updatedAt: row.updatedAt,
      })),
      ...draftRows.map((row) => ({
        company: row.company,
        id: `draft:${row.id}`,
        kind: "Draft" as const,
        leadId: row.leadId,
        roleTitle: row.roleTitle,
        status: row.status.replaceAll("_", " "),
        updatedAt: row.updatedAt,
      })),
    ].sort((left, right) => right.updatedAt.getTime() - left.updatedAt.getTime());
    return { documents };
  } catch (error) {
    return unavailable({ documents: [] }, error);
  }
}

export async function getInboxSnapshot(): Promise<Snapshot<{
  inboundOpportunities: Array<{
    company: string;
    id: string;
    kind: "client_inquiry" | "interview_request" | "offer" | "other" | "recruiter_intro" | "referral";
    leadId: string;
    qualityScore: number | null;
    receivedAt: Date;
    roleTitle: string;
    senderName: string | null;
    status: "accepted" | "declined" | "new" | "ready" | "waiting";
    subject: string;
  }>;
  items: Array<{
    company: string;
    id: string;
    kind: "Inbound message" | "Reply detected";
    leadId: string;
    occurredAt: Date;
    roleTitle: string;
    subject: string;
  }>;
  queuedCount: number;
}>> {
  if (!process.env.DATABASE_URL) {
    return { inboundOpportunities: [], items: [], queuedCount: 0, unavailableReason: "Database is not configured." };
  }

  try {
    const [replyRows, inboundRows, inboundOpportunities, queuedTasks] = await Promise.all([
      getDb()
        .select({
          company: leads.company,
          id: events.id,
          leadId: leads.id,
          occurredAt: events.occurredAt,
          roleTitle: leads.roleTitle,
        })
        .from(events)
        .innerJoin(leads, eq(events.leadId, leads.id))
        .where(eq(events.type, "reply_detected"))
        .orderBy(desc(events.occurredAt))
        .limit(40),
      getDb()
        .select({
          company: leads.company,
          id: touches.id,
          leadId: leads.id,
          occurredAt: touches.sentAt,
          roleTitle: leads.roleTitle,
          subject: touches.subject,
        })
        .from(touches)
        .innerJoin(leads, eq(touches.leadId, leads.id))
        .where(
          and(
            eq(touches.direction, "inbound"),
            sql`${touches.templateKey} IS DISTINCT FROM 'inbound_intake'`,
          ),
        )
        .orderBy(desc(touches.sentAt))
        .limit(40),
      getDb()
        .select({
          company: leads.company,
          id: inboundIntakes.id,
          kind: inboundIntakes.kind,
          leadId: leads.id,
          qualityScore: inboundIntakes.qualityScore,
          receivedAt: inboundIntakes.receivedAt,
          roleTitle: leads.roleTitle,
          senderName: inboundIntakes.senderName,
          status: inboundIntakes.status,
          subject: inboundIntakes.subject,
        })
        .from(inboundIntakes)
        .innerJoin(leads, eq(inboundIntakes.leadId, leads.id))
        .orderBy(desc(inboundIntakes.receivedAt))
        .limit(40),
      getDb()
        .select({ id: tasks.id })
        .from(tasks)
        .where(
          and(
            eq(tasks.type, "inbound_triage"),
            inArray(tasks.status, ["queued", "rework", "human_flagged"]),
          ),
        ),
    ]);
    const items = [
      ...replyRows.map((row) => ({
        ...row,
        kind: "Reply detected" as const,
        subject: "Reply detected",
      })),
      ...inboundRows.map((row) => ({
        ...row,
        kind: "Inbound message" as const,
        subject: row.subject || "Inbound message",
      })),
    ].sort((left, right) => right.occurredAt.getTime() - left.occurredAt.getTime());
    return {
      inboundOpportunities,
      items,
      queuedCount: queuedTasks.length,
    };
  } catch (error) {
    return unavailable({ inboundOpportunities: [], items: [], queuedCount: 0 }, error);
  }
}
