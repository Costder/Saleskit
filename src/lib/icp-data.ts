import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { icpEvaluations, icpProfiles, leads } from "@/db/schema";
import type { IcpEvaluation } from "./icp";

export const defaultIcpProfileText = `My ideal employer is a founder-led, AI-native startup that values demonstrated execution more than traditional credentials. The company has real funding, revenue, or a credible path to both and is willing to pay competitively for someone who can independently own important technical and product outcomes.

They may be building B2B software, AI-powered business tools, internal agent workflows, developer infrastructure, agent platforms, AI-native marketplaces, consumer applications, games, creator products, or products that connect AI models with payments, business systems, data, and external tools.

The founder has an important technical or operational problem that needs more than predefined tickets. They need someone who can clarify an ambiguous objective, identify the underlying problem, design the architecture, build the system, connect it to the business, and keep improving it after launch.

The best fit is a small, fast-moving team where I can work directly with founders, own complete systems, contribute to product decisions, and design and build AI products, agent workflows, and business automation from the ground up.`;

export type IcpWorkspaceSnapshot = {
  evaluations: Array<{
    company: string;
    evaluatedAt: Date;
    id: string;
    leadId: string;
    managerVerdict: "escalate" | "pass" | "reject" | "rework";
    qualityScore: number;
    recommendation: IcpEvaluation["recommendation"];
    roleTitle: string;
    score: number;
    summary: string;
  }>;
  leads: Array<{
    company: string;
    contactName: string | null;
    contactRole: string | null;
    id: string;
    roleTitle: string;
  }>;
  profile: {
    id: string | null;
    name: string;
    problemsText: string;
    profileText: string;
    proofText: string;
    solutionsText: string;
  };
  unavailableReason?: string;
};

const blankProfile = {
  id: null,
  name: "My ideal customer",
  problemsText: "",
  profileText: defaultIcpProfileText,
  proofText: "",
  solutionsText: "",
};

export async function getIcpWorkspaceSnapshot(
  selectedLeadId?: string,
): Promise<IcpWorkspaceSnapshot> {
  if (!process.env.DATABASE_URL) {
    return { evaluations: [], leads: [], profile: blankProfile, unavailableReason: "Database is not configured." };
  }

  try {
    const db = getDb();
    const [profileRows, leadRows, evaluationRows, selectedLeadRows] = await Promise.all([
      db
        .select({
          id: icpProfiles.id,
          name: icpProfiles.name,
          problemsText: icpProfiles.problemsText,
          profileText: icpProfiles.profileText,
          proofText: icpProfiles.proofText,
          solutionsText: icpProfiles.solutionsText,
        })
        .from(icpProfiles)
        .where(eq(icpProfiles.isActive, true))
        .orderBy(desc(icpProfiles.updatedAt))
        .limit(1),
      db
        .select({
          company: leads.company,
          contactName: leads.contactName,
          contactRole: leads.contactRole,
          id: leads.id,
          roleTitle: leads.roleTitle,
        })
        .from(leads)
        .orderBy(desc(leads.updatedAt))
        .limit(50),
      db
        .select({
          company: leads.company,
          evaluatedAt: icpEvaluations.evaluatedAt,
          evaluation: icpEvaluations.evaluation,
          id: icpEvaluations.id,
          leadId: leads.id,
          managerVerdict: icpEvaluations.managerVerdict,
          qualityScore: icpEvaluations.qualityScore,
          roleTitle: leads.roleTitle,
        })
        .from(icpEvaluations)
        .innerJoin(leads, eq(icpEvaluations.leadId, leads.id))
        .orderBy(desc(icpEvaluations.evaluatedAt))
        .limit(30),
      selectedLeadId
        ? db
            .select({
              company: leads.company,
              contactName: leads.contactName,
              contactRole: leads.contactRole,
              id: leads.id,
              roleTitle: leads.roleTitle,
            })
            .from(leads)
            .where(eq(leads.id, selectedLeadId))
            .limit(1)
        : Promise.resolve([]),
    ]);
    const profile = profileRows[0] ?? blankProfile;
    const leadOptions = [...selectedLeadRows, ...leadRows].filter(
      (lead, index, rows) => rows.findIndex((candidate) => candidate.id === lead.id) === index,
    );

    return {
      evaluations: evaluationRows.map((row) => ({
        company: row.company,
        evaluatedAt: row.evaluatedAt,
        id: row.id,
        leadId: row.leadId,
        managerVerdict: row.managerVerdict,
        qualityScore: row.qualityScore,
        recommendation: row.evaluation.recommendation,
        roleTitle: row.roleTitle,
        score: row.evaluation.fit_score,
        summary: row.evaluation.summary.text,
      })),
      leads: leadOptions,
      profile,
    };
  } catch (error) {
    return {
      evaluations: [],
      leads: [],
      profile: blankProfile,
      unavailableReason: error instanceof Error ? error.message : "Ideal customer data is unavailable.",
    };
  }
}
