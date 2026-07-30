import { describe, expect, test, vi } from "vitest";
import {
  briefs,
  dailyDigests,
  drafts,
  events,
  icpEvaluations,
  leads,
  notes,
  relationshipMilestones,
  reviews,
  tasks,
} from "@/db/schema";
import { encryptGmailRefreshToken } from "./gmail-token";
import {
  aftercareLeadsJob,
  buildBriefsJob,
  cadenceTickJob,
  dailyDigestJob,
  evaluateIcpJob,
  ingestHnLeads,
  jobHandlers,
  researchLeadsJob,
  scanGmailInbox,
  scoreLeadsJob,
  triageInboundJob,
  weeklyReviewJob,
} from "./jobs";

function selectBuilder(rows: unknown[]) {
  return {
    from: vi.fn(async () => rows),
  };
}

const briefJobLead = {
  id: "8fcd6268-8fd6-4e7b-8772-1b9a102c3b46",
  company: "Acme AI",
  companyDomain: "https://acme.example",
  contactName: "Avery",
  contactRole: "Head of AI",
  contactEmail: "avery@acme.example",
  contactXHandle: null,
  contactLinkedinUrl: null,
  roleTitle: "Forward Deployed Engineer",
  source: "hn",
  sourceRef: "comment-1",
  sourceUrl: "https://news.ycombinator.com/item?id=1",
};

const validBriefBody = [
  "## Company snapshot",
  "Acme builds eval tooling for agent teams. [1]",
  "## The person",
  "The hiring contact leads applied AI. [2]",
  "## Likely pain",
  "They need trustworthy demos with visible permissions. [1]",
  "## Questions",
  "- Where do demos lose buyer trust today?",
  "- Which evals are visible to customers?",
  "- What should a field engineer prove in week one?",
  "## I built the thing you need",
  "the candidate has built agent tooling with permissions and eval coverage.",
  "## Comp and context flags",
  "Remote-friendly role with early-stage ambiguity.",
].join("\n");

describe("scheduled job handlers", () => {
  test("scan-gmail is a harmless no-op until readonly credentials are configured", async () => {
    await expect(
      scanGmailInbox({} as never, { env: {}, fetcher: vi.fn() as never }),
    ).resolves.toEqual({
      itemsProcessed: 0,
      summary: "gmail credentials not configured",
    });
  });

  test("scan-gmail imports alert leads and records replies without sending mail", async () => {
    const key = Buffer.alloc(32, 4).toString("base64");
    const leadReturning = vi.fn(async () => [{ id: "alert-lead" }]);
    const leadOnConflictDoNothing = vi.fn(() => ({ returning: leadReturning }));
    const leadValues = vi.fn(() => ({
      onConflictDoNothing: leadOnConflictDoNothing,
    }));
    const eventValues = vi.fn(async () => undefined);
    const insert = vi.fn((table) => {
      if (table === leads) {
        return { values: leadValues };
      }

      if (table === events) {
        return { values: eventValues };
      }

      throw new Error("unexpected insert table");
    });
    const set = vi.fn(() => ({ where: vi.fn(async () => undefined) }));
    const update = vi.fn(() => ({ set }));
    const select = vi
      .fn()
      .mockReturnValueOnce(selectBuilder([
        {
          gmailLabelFilters: {
            alertSenders: ["jobs.example"],
            replySearchQueries: ["in:inbox label:jobpilot"],
          },
        },
      ]))
      .mockReturnValueOnce({
        from: vi.fn(async () => [
          {
            leadId: "reply-lead",
            stage: "in_sequence",
            score: 8,
            qualification: {
              pain: { value: true, note: "pain" },
              buyer: { value: true, note: "buyer" },
              fit: { value: true, note: "fit" },
              timing: { value: true, note: "timing" },
            },
            sequenceStep: 1,
            reviveCount: 0,
            nextTouchDate: null,
            reviveAt: null,
            contactEmail: "hiring@example.com",
          },
        ]),
      })
      .mockReturnValueOnce({
        from: vi.fn(async () => []),
      })
      .mockReturnValueOnce({
        from: vi.fn(async () => []),
      });
    const db = {
      insert,
      select,
      update,
    };
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = input.toString();

      if (url === "https://oauth2.googleapis.com/token") {
        return Response.json({
          access_token: "access-token",
          scope: "https://www.googleapis.com/auth/gmail.readonly",
        });
      }

      if (url.includes("/messages?") && decodeURIComponent(url).includes("jobs.example")) {
        return Response.json({
          messages: [{ id: "alert-1", threadId: "thread-alert" }],
        });
      }

      if (url.includes("/messages?") && decodeURIComponent(url).includes("label:jobpilot")) {
        return Response.json({
          messages: [{ id: "reply-1", threadId: "thread-reply" }],
        });
      }

      if (url.includes("/messages/alert-1") && url.includes("format=metadata")) {
        return Response.json({
          id: "alert-1",
          threadId: "thread-alert",
          payload: {
            headers: [
              { name: "From", value: "jobs@linkedin.com" },
              { name: "Subject", value: "New jobs" },
            ],
          },
        });
      }

      if (url.includes("/messages/alert-1") && url.includes("format=full")) {
        return Response.json({
          id: "alert-1",
          payload: {
            mimeType: "text/plain",
            body: {
              data: Buffer.from(
                [
                  "OpenAI is hiring a Forward Deployed Engineer",
                  "Location: Remote",
                  "Apply: https://www.linkedin.com/jobs/view/123",
                ].join("\n"),
              ).toString("base64url"),
            },
          },
        });
      }

      if (url.includes("/messages/reply-1") && url.includes("format=metadata")) {
        return Response.json({
          id: "reply-1",
          threadId: "thread-reply",
          payload: {
            headers: [
              { name: "From", value: "Hiring <hiring@example.com>" },
              { name: "Subject", value: "Re: the candidate intro" },
            ],
          },
        });
      }

      throw new Error(`unexpected fetch ${url}`);
    });

    const result = await scanGmailInbox(db as never, {
      env: {
        GOOGLE_CLIENT_ID: "client-id",
        GOOGLE_CLIENT_SECRET: "client-secret",
        GMAIL_REFRESH_TOKEN_ENCRYPTION_KEY: key,
        GMAIL_REFRESH_TOKEN_ENCRYPTED: encryptGmailRefreshToken(
          "refresh-token",
          key,
        ),
      },
      fetcher,
      now: new Date("2026-07-09T08:00:00.000Z"),
    });

    expect(result).toEqual({
      itemsProcessed: 2,
      summary: "inserted 1 alert lead; detected 1 reply",
    });
    expect(leadValues).toHaveBeenCalledWith([
      expect.objectContaining({
        company: "OpenAI",
        roleTitle: "Forward Deployed Engineer",
        source: "email_alert",
        sourceRef: "alert-1",
        officialApplyUrl: "https://www.linkedin.com/jobs/view/123",
      }),
    ]);
    expect(eventValues).toHaveBeenCalledWith([
      expect.objectContaining({
        leadId: "reply-lead",
        type: "reply_detected",
        metadata: expect.objectContaining({
          messageId: "reply-1",
          from: "hiring@example.com",
        }),
      }),
      expect.objectContaining({
        leadId: "reply-lead",
        type: "stage_change",
        metadata: expect.objectContaining({
          from: "in_sequence",
          to: "replied",
          reason: "reply_detected",
        }),
      }),
    ]);
    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({
        stage: "replied",
      }),
    );
  });

  test("scan-gmail matches replies by logged touch subject when contact email is missing", async () => {
    const key = Buffer.alloc(32, 4).toString("base64");
    const leadValues = vi.fn(() => ({
      onConflictDoNothing: vi.fn(() => ({ returning: vi.fn(async () => []) })),
    }));
    const eventValues = vi.fn(async () => undefined);
    const set = vi.fn(() => ({ where: vi.fn(async () => undefined) }));
    const db = {
      insert: vi.fn((table) =>
        table === leads ? { values: leadValues } : { values: eventValues },
      ),
      update: vi.fn(() => ({ set })),
      select: vi
        .fn()
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce({
          from: vi.fn(async () => [
            {
              leadId: "reply-lead",
              stage: "in_sequence",
              score: 8,
              qualification: null,
              sequenceStep: 1,
              reviveCount: 0,
              nextTouchDate: null,
              reviveAt: null,
              contactEmail: null,
            },
          ]),
        })
        .mockReturnValueOnce({
          from: vi.fn(async () => [
            {
              leadId: "reply-lead",
              subject: "the candidate intro",
            },
          ]),
        })
        .mockReturnValueOnce({
          from: vi.fn(async () => []),
        }),
    };
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = input.toString();

      if (url === "https://oauth2.googleapis.com/token") {
        return Response.json({
          access_token: "access-token",
          scope: "https://www.googleapis.com/auth/gmail.readonly",
        });
      }

      if (url.includes("/messages?") && url.includes("linkedin.com")) {
        return Response.json({ messages: [] });
      }

      if (url.includes("/messages?") && url.includes("newer_than")) {
        return Response.json({
          messages: [{ id: "reply-1", threadId: "thread-reply" }],
        });
      }

      if (url.includes("/messages/reply-1") && url.includes("format=metadata")) {
        return Response.json({
          id: "reply-1",
          threadId: "thread-reply",
          payload: {
            headers: [
              { name: "From", value: "unknown@example.com" },
              { name: "Subject", value: "Re: the candidate intro" },
            ],
          },
        });
      }

      throw new Error(`unexpected fetch ${url}`);
    });

    const result = await scanGmailInbox(db as never, {
      env: {
        GOOGLE_CLIENT_ID: "client-id",
        GOOGLE_CLIENT_SECRET: "client-secret",
        GMAIL_REFRESH_TOKEN_ENCRYPTION_KEY: key,
        GMAIL_REFRESH_TOKEN_ENCRYPTED: encryptGmailRefreshToken(
          "refresh-token",
          key,
        ),
      },
      fetcher,
      now: new Date("2026-07-09T08:00:00.000Z"),
    });

    expect(result.itemsProcessed).toBe(1);
    expect(eventValues).toHaveBeenCalledWith([
      expect.objectContaining({
        metadata: expect.objectContaining({ reason: "subject" }),
      }),
      expect.objectContaining({ type: "stage_change" }),
    ]);
  });

  test("ingest-hn fetches HN candidates and upserts new leads", async () => {
    const returning = vi.fn(async () => [{ id: "lead-1" }]);
    const onConflictDoNothing = vi.fn(() => ({ returning }));
    const values = vi.fn(() => ({ onConflictDoNothing }));
    const db = {
      insert: vi.fn(() => ({ values })),
    };
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = input.toString();

      if (url.includes("tags=story")) {
        return Response.json({
          hits: [
            {
              objectID: "story-1",
              title: "Ask HN: Who is hiring? (July 2026)",
              created_at_i: 2,
            },
          ],
        });
      }

      return Response.json({
        hits: [
          {
            objectID: "comment-1",
            story_id: "story-1",
            comment_text: "Acme AI | Forward Deployed Engineer | Remote",
          },
        ],
      });
    });

    const result = await ingestHnLeads(db as never, { fetcher });

    expect(result).toEqual({
      itemsProcessed: 1,
      summary: "parsed 1 HN candidate; inserted 1 new lead",
    });
    expect(values).toHaveBeenCalledWith([
      expect.objectContaining({
        company: "Acme AI",
        roleTitle: "Forward Deployed Engineer",
        source: "hn",
        sourceRef: "comment-1",
        compNote: "HN source evidence: Acme AI | Forward Deployed Engineer | Remote",
      }),
    ]);
    expect(onConflictDoNothing).toHaveBeenCalled();
  });

  test("score-leads routes unscored prospects into queued score tasks", async () => {
    const values = vi.fn(async () => undefined);
    const db = {
      select: vi
        .fn()
        .mockReturnValueOnce(
          selectBuilder([
            {
              id: "8fcd6268-8fd6-4e7b-8772-1b9a102c3b46",
              stage: "prospect",
              score: null,
              nextTouchDate: null,
              sequenceStep: 0,
              reviveAt: null,
            },
          ]),
        )
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([
          {
            leadId: "8fcd6268-8fd6-4e7b-8772-1b9a102c3b46",
            author: "agent",
            kind: "company_research",
          },
        ]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([])),
      insert: vi.fn(() => ({ values })),
    };

    const result = await jobHandlers["score-leads"](db as never);

    expect(result.itemsProcessed).toBe(1);
    expect(values).toHaveBeenCalledWith([
      expect.objectContaining({
        type: "score",
        status: "queued",
        assignedTier: "worker",
      }),
    ]);
  });

  test("research-leads stores a QA-approved research packet before qualification", async () => {
    const taskValues = vi.fn(async () => undefined);
    const noteValues = vi.fn(async () => undefined);
    const reviewValues = vi.fn(async () => undefined);
    const set = vi.fn(() => ({ where: vi.fn(async () => undefined) }));
    const researchLead = {
      ...briefJobLead,
      stage: "prospect" as const,
      score: null,
      nextTouchDate: null,
      sequenceStep: 0,
      reviveAt: null,
    };
    const db = {
      select: vi
        .fn()
        .mockReturnValueOnce(selectBuilder([researchLead]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([
          { id: "task-research", leadId: researchLead.id, mandate: { tokenBudget: 900 }, reworkCount: 0, type: "research", status: "queued" },
        ]))
        .mockReturnValueOnce(selectBuilder([researchLead]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([])),
      insert: vi.fn((table) => {
        if (table === tasks) return { values: taskValues };
        if (table === notes) return { values: noteValues };
        if (table === reviews) return { values: reviewValues };
        throw new Error("unexpected insert table");
      }),
      transaction: async function (
        this: unknown,
        work: (tx: unknown) => Promise<unknown>,
      ) {
        expect(this).toBe(db);
        return work(this);
      },
      update: vi.fn(() => ({ set })),
    };
    const callManagerReview = vi.fn(async () => ({
      verdict: "pass",
      rubric_scores: { factuality: { pass: true, reason: "All cited claims use the supplied sources." } },
      fix_instructions: null,
    }));

    const result = await researchLeadsJob(db as never, {
      buildResearchPacket: async () => ({
        lead: briefJobLead,
        sources: [
          { kind: "website", url: "https://acme.example", snippet: "Acme builds evaluation tools." },
          { kind: "hn_mention", url: "https://news.ycombinator.com/item?id=1", snippet: "Acme is hiring a forward deployed engineer." },
        ],
        generatedAt: "2026-07-09T08:00:00.000Z",
      }),
      callManagerReview,
      callResearchModel: async () => ({
        company_snapshot: { summary: "Acme builds evaluation tools.", source_ids: ["S1"] },
        opportunity: { summary: "The role is forward deployed and customer-facing.", source_ids: ["S2"] },
        company_insights: [
          { insight: "Acme sells evaluation tooling.", why_it_matters: "the candidate can show production eval work.", source_ids: ["S1"] },
          { insight: "The role is forward deployed.", why_it_matters: "Customer proof matters in the interview.", source_ids: ["S2"] },
        ],
        interviewer_insights: [
          { insight: "No direct interviewer evidence was supplied.", why_it_matters: "Ask who owns the decision.", source_ids: [] },
        ],
        call_questions: [
          "Which customer problem is most urgent?",
          "What proves success in the first 30 days?",
          "Who evaluates technical and customer-facing work?",
        ],
        close_strategy: ["Lead with production proof.", "Tie proof to the urgent customer problem."],
        first_move: "Send a concise role-specific note.",
        risks: ["The hiring manager is not identified."],
      }),
      now: new Date("2026-07-09T08:00:00.000Z"),
    });

    expect(result.itemsProcessed).toBe(2);
    expect(callManagerReview).toHaveBeenCalledWith(
      expect.objectContaining({
        deterministicQuality: expect.objectContaining({ passed: true, score: 100 }),
        taskType: "research",
      }),
    );
    expect(noteValues).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ kind: "company_research" }),
        expect.objectContaining({ kind: "research_quality" }),
      ]),
    );
  });

  test("aftercare creates one QA-approved five-checkpoint relationship plan", async () => {
    const taskValues = vi.fn(async () => undefined);
    const milestoneValues = vi.fn<(values: Array<{ dayOffset: number }>) => Promise<void>>(async () => undefined);
    const noteValues = vi.fn(async () => undefined);
    const reviewValues = vi.fn(async () => undefined);
    const set = vi.fn(() => ({ where: vi.fn(async () => undefined) }));
    const aftercareLead = {
      ...briefJobLead,
      stage: "closed_won" as const,
      stageChangedAt: new Date("2026-07-01T15:00:00.000Z"),
      score: 10,
      nextTouchDate: null,
      sequenceStep: 0,
      reviveAt: null,
    };
    const db = {
      select: vi
        .fn()
        .mockReturnValueOnce(selectBuilder([aftercareLead]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([
          { id: "task-aftercare", leadId: aftercareLead.id, mandate: { tokenBudget: 900 }, reworkCount: 0, type: "aftercare", status: "queued" },
        ]))
        .mockReturnValueOnce(selectBuilder([aftercareLead]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([])),
      insert: vi.fn((table) => {
        if (table === tasks) return { values: taskValues };
        if (table === relationshipMilestones) return { values: milestoneValues };
        if (table === notes) return { values: noteValues };
        if (table === reviews) return { values: reviewValues };
        throw new Error("unexpected insert table");
      }),
      update: vi.fn(() => ({ set })),
    };
    const callManagerReview = vi.fn(async () => ({
      verdict: "pass",
      rubric_scores: { factuality: { pass: true, reason: "The plan stays within the supplied lead context." } },
      fix_instructions: null,
    }));

    const result = await aftercareLeadsJob(db as never, {
      callManagerReview,
      callAftercareModel: async () => ({
        relationship_goal: "Build a reliable working relationship after accepting the role.",
        milestones: [
          { day_offset: 0, title: "Confirm day-one alignment", next_action: "Thank the hiring team and confirm the first onboarding contact.", success_criteria: "The next owner and first date are confirmed.", evidence_to_record: "Name the owner and the confirmed date." },
          { day_offset: 7, title: "Check first-week progress", next_action: "Ask whether the first-week priorities are clear and unblock any access issue.", success_criteria: "Priorities and one next step are documented.", evidence_to_record: "Record the priority and any unblocker." },
          { day_offset: 30, title: "Review first-month value", next_action: "Review the first meaningful outcome with the manager and agree the next goal.", success_criteria: "A concrete result and next goal are captured.", evidence_to_record: "Record the result, owner, and next goal." },
          { day_offset: 60, title: "Check relationship health", next_action: "Ask for direct feedback on communication, ownership, and remaining risks.", success_criteria: "Feedback is recorded with a response plan for any risk.", evidence_to_record: "Record feedback and the response plan." },
          { day_offset: 90, title: "Plan the next quarter", next_action: "Review the first-quarter outcome and agree the next high-value objective.", success_criteria: "The next-quarter objective and success measure are agreed.", evidence_to_record: "Record the objective and success measure." },
        ],
        risks: ["The hiring team may change priorities during onboarding."],
      }),
      now: new Date("2026-07-01T15:00:00.000Z"),
    });

    expect(result.itemsProcessed).toBe(1);
    expect(callManagerReview).toHaveBeenCalledWith(
      expect.objectContaining({
        deterministicQuality: expect.objectContaining({ passed: true, score: 100 }),
        taskType: "aftercare",
      }),
    );
    expect(milestoneValues).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ dayOffset: 0, dueDate: new Date("2026-07-01T00:00:00.000Z") }),
        expect.objectContaining({ dayOffset: 90, dueDate: new Date("2026-09-29T00:00:00.000Z") }),
      ]),
    );
    expect(milestoneValues.mock.calls[0]?.[0]).toHaveLength(5);
    expect(noteValues).toHaveBeenCalledWith(expect.objectContaining({ kind: "aftercare" }));
    expect(reviewValues).toHaveBeenCalled();
  });

  test("triage-inbound stores a QA-approved reply and offer packet", async () => {
    const noteValues = vi.fn(async () => undefined);
    const reviewValues = vi.fn(async () => undefined);
    const set = vi.fn(() => ({ where: vi.fn(async () => undefined) }));
    const inboundLead = { ...briefJobLead };
    const db = {
      select: vi
        .fn()
        .mockReturnValueOnce(selectBuilder([
          { id: "task-inbound", leadId: inboundLead.id, mandate: { inputRefs: ["intake-1"], tokenBudget: 1000 }, reworkCount: 0, type: "inbound_triage", status: "queued" },
        ]))
        .mockReturnValueOnce(selectBuilder([inboundLead]))
        .mockReturnValueOnce(selectBuilder([
          { id: "intake-1", leadId: inboundLead.id, rawBody: "We are pleased to offer you an FDE role.", receivedAt: new Date("2026-07-09T08:00:00.000Z"), senderEmail: "avery@acme.example", senderName: "Avery", status: "new", subject: "Offer" },
        ]))
        .mockReturnValueOnce(selectBuilder([])),
      insert: vi.fn((table) => {
        if (table === notes) return { values: noteValues };
        if (table === reviews) return { values: reviewValues };
        throw new Error("unexpected insert table");
      }),
      update: vi.fn(() => ({ set })),
    };
    const callManagerReview = vi.fn(async () => ({
      verdict: "pass",
      rubric_scores: { factuality: { pass: true, reason: "Every fact has source evidence." } },
      fix_instructions: null,
    }));

    const result = await triageInboundJob(db as never, {
      buildResearchPacket: async () => ({
        lead: briefJobLead,
        sources: [{ kind: "website", url: "https://acme.example", snippet: "Acme builds evaluation tools." }],
        generatedAt: "2026-07-09T08:00:00.000Z",
      }),
      callManagerReview,
      callInboundModel: async () => ({
        kind: "offer",
        urgency: "reply_today",
        summary: { text: "Acme sent an FDE offer.", evidence: ["message"] },
        facts: [
          { text: "The message contains an offer.", evidence: ["message"] },
          { text: "Acme builds evaluation tooling.", evidence: ["S1"] },
        ],
        reply_draft: { subject: "Re: FDE offer", body: "Thank you for the offer. I am excited about the opportunity and would like to review the scope, compensation, and decision timeline before confirming a decision." },
        call_questions: ["What does success look like in the first 30 days?", "Who owns term clarification?", "Which customer outcomes are most urgent?"],
        close_plan: ["Acknowledge receipt today.", "Confirm the decision path and open questions."],
        offer_checklist: ["Base compensation", "Equity and vesting", "Decision deadline"],
        risks: ["The full employment terms are not in the message."],
      }),
      now: new Date("2026-07-09T08:00:00.000Z"),
    });

    expect(result.itemsProcessed).toBe(1);
    expect(callManagerReview).toHaveBeenCalledWith(
      expect.objectContaining({
        deterministicQuality: expect.objectContaining({ passed: true, score: 100 }),
        taskType: "inbound_triage",
      }),
    );
    expect(noteValues).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ kind: "inbound_packet" }),
        expect.objectContaining({ kind: "inbound_response" }),
        expect.objectContaining({ kind: "inbound_quality" }),
      ]),
    );
  });

  test("evaluate-icp stores a manager-approved fit evaluation without changing pipeline stage", async () => {
    const evaluationValues = vi.fn(async () => undefined);
    const reviewValues = vi.fn(async () => undefined);
    const set = vi.fn(() => ({ where: vi.fn(async () => undefined) }));
    const icpLead = { ...briefJobLead };
    const db = {
      select: vi
        .fn()
        .mockReturnValueOnce(selectBuilder([
          { id: "task-icp", leadId: icpLead.id, mandate: { inputRefs: ["profile-1"], tokenBudget: 750 }, reworkCount: 0, type: "icp_evaluate", status: "queued" },
        ]))
        .mockReturnValueOnce(selectBuilder([icpLead]))
        .mockReturnValueOnce(selectBuilder([
          {
            id: "profile-1",
            isActive: true,
            name: "Founder-led AI startups",
            profileText: "Founder-led AI startup with a real operational problem and room for a hands-on builder to own systems from architecture through production.",
            problemsText: "Turn agent prototypes into reliable operating workflows.",
            solutionsText: "Build workflows with integrations, approvals, monitoring, and recovery.",
            proofText: "Shipped agent infrastructure and operating tools.",
          },
        ]))
        .mockReturnValueOnce(selectBuilder([
          { leadId: icpLead.id, kind: "company_research", createdAt: new Date("2026-07-09T08:00:00.000Z"), body: "Acme builds AI operations tools for agent teams." },
        ]))
        .mockReturnValueOnce(selectBuilder([])),
      insert: vi.fn((table) => {
        if (table === icpEvaluations) return { values: evaluationValues };
        if (table === reviews) return { values: reviewValues };
        throw new Error("unexpected insert table");
      }),
      update: vi.fn(() => ({ set })),
    };
    const callManagerReview = vi.fn(async () => ({
      verdict: "pass",
      rubric_scores: { evidence: { pass: true, reason: "Every claim cites the supplied packet." } },
      fix_instructions: null,
    }));

    const result = await evaluateIcpJob(db as never, {
      callIcpEvaluator: async () => ({
        fit_score: 88,
        recommendation: "pursue_now",
        summary: { text: "Acme is hiring an FDE for agent tooling in an AI operations company.", source_ids: ["L1"] },
        matched_traits: [
          { text: "The role is a hands-on FDE opportunity.", source_ids: ["L1"] },
          { text: "The company builds AI operations tools.", source_ids: ["R1"] },
        ],
        problems_to_solve: [{
          problem: "The team needs reliable agent workflows that reduce operational load.",
          evidence: { text: "The job and company research both center agent tooling.", source_ids: ["L1", "R1"] },
          how_you_can_help: "Build the workflow, integrations, approvals, monitoring, and recovery path as one operating system.",
        }],
        offer: {
          positioning: "A builder who can turn agent concepts into reliable business systems.",
          offer: "Map the most valuable workflow and ship a safe production-ready first release.",
          proof_to_use: "Show the shipped agent infrastructure and the monitoring decisions behind it.",
          first_step: "Ask which founder workflow is still manual and identify the smallest useful release.",
        },
        questions_to_ask: ["Which workflow still depends directly on a founder?", "What must be visible before an agent can be trusted in production?"],
        risks: ["The role scope may be narrower than the opportunity wording suggests."],
      }),
      callManagerReview,
      now: new Date("2026-07-09T08:00:00.000Z"),
    });

    expect(result.itemsProcessed).toBe(1);
    expect(callManagerReview).toHaveBeenCalledWith(
      expect.objectContaining({
        deterministicQuality: expect.objectContaining({ passed: true, score: 100 }),
        taskType: "icp_evaluate",
      }),
    );
    expect(evaluationValues).toHaveBeenCalledWith(
      expect.objectContaining({
        leadId: icpLead.id,
        managerVerdict: "pass",
        qualityScore: 100,
      }),
    );
  });

  test("score-leads processes queued scores and advances a qualified lead", async () => {
    const eventValues = vi.fn(async () => undefined);
    const reviewValues = vi.fn(async () => undefined);
    const set = vi.fn(() => ({ where: vi.fn(async () => undefined) }));
    const now = new Date("2026-07-09T08:00:00.000Z");
    const scoreLead = {
      ...briefJobLead,
      locationType: "remote",
      roleTrack: "other",
      stage: "prospect",
      score: null,
      qualification: null,
      sequenceStep: 0,
      reviveCount: 0,
      nextTouchDate: null,
      reviveAt: null,
      compNote: null,
    };
    const db = {
      select: vi
        .fn()
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(
          selectBuilder([
            {
              id: "task-score",
              leadId: scoreLead.id,
              reworkCount: 0,
              type: "score",
              status: "queued",
            },
          ]),
        )
        .mockReturnValueOnce(selectBuilder([scoreLead]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([])),
      insert: vi.fn((table) => {
        if (table === events) {
          return { values: eventValues };
        }

        if (table === reviews) {
          return { values: reviewValues };
        }

        throw new Error("unexpected insert table");
      }),
      update: vi.fn(() => ({ set })),
    };
    const callScorerModel = vi.fn(async () => ({
      score: 8,
      rationale: "Agents +3, MCP +2, TypeScript +1, FDE wording +1, seed stage +1.",
      qualification: {
        pain: { value: true, note: "Agent eval pain is explicit." },
        buyer: { value: true, note: "Founder-led company." },
        fit: { value: true, note: "TypeScript and Postgres overlap." },
        timing: { value: true, note: "Active hiring signal." },
      },
      role_track: "fde",
      extracted: {
        company: "Acme AI",
        domain: "acme.example",
        contact_name: "Avery",
        contact_email: "avery@acme.example",
        comp_note: "No compensation listed.",
      },
    }));
    const callManagerReview = vi.fn(async () => ({
      verdict: "pass",
      rubric_scores: {
        evidence_quality: { pass: true, reason: "Rationale cites each adjustment." },
      },
      fix_instructions: null,
    }));

    const result = await scoreLeadsJob(db as never, {
      callManagerReview,
      callScorerModel,
      now,
    });

    expect(result.itemsProcessed).toBe(1);
    expect(callScorerModel).toHaveBeenCalledWith(
      expect.objectContaining({ id: scoreLead.id }),
      undefined,
    );
    expect(callManagerReview).toHaveBeenCalledWith(
      expect.objectContaining({
        artifact: expect.objectContaining({ score: 8 }),
        taskType: "score",
      }),
    );
    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({
        score: 8,
        scoreRationale: expect.stringContaining("Agents +3"),
        roleTrack: "fde",
        stage: "qualified",
        stageChangedAt: now,
      }),
    );
    expect(set).not.toHaveBeenCalledWith(
      expect.objectContaining({ score: 8, company: expect.any(String) }),
    );
    expect(set).not.toHaveBeenCalledWith(
      expect.objectContaining({ score: 8, contactEmail: expect.any(String) }),
    );
    expect(eventValues).toHaveBeenCalledWith([
      expect.objectContaining({
        leadId: scoreLead.id,
        type: "stage_change",
        metadata: {
          from: "prospect",
          to: "qualified",
          reason: "score_completed",
        },
      }),
    ]);
    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "approved",
        outputRef: `lead:${scoreLead.id}`,
      }),
    );
    expect(reviewValues).toHaveBeenCalledWith([
      expect.objectContaining({
        taskId: "task-score",
        reviewerTier: "manager",
        verdict: "pass",
      }),
    ]);
  });

  test("score-leads retries once after malformed scorer output", async () => {
    const set = vi.fn(() => ({ where: vi.fn(async () => undefined) }));
    const now = new Date("2026-07-09T08:00:00.000Z");
    const scoreLead = {
      ...briefJobLead,
      locationType: "remote",
      roleTrack: "other",
      stage: "prospect",
      score: null,
      qualification: null,
      sequenceStep: 0,
      reviveCount: 0,
      nextTouchDate: null,
      reviveAt: null,
      compNote: null,
    };
    const db = {
      select: vi
        .fn()
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(
          selectBuilder([
            {
              id: "task-score",
              leadId: scoreLead.id,
              reworkCount: 0,
              type: "score",
              status: "queued",
            },
          ]),
        )
        .mockReturnValueOnce(selectBuilder([scoreLead]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([])),
      insert: vi.fn(() => ({ values: vi.fn(async () => undefined) })),
      update: vi.fn(() => ({ set })),
    };
    const callScorerModel = vi
      .fn()
      .mockResolvedValueOnce({ score: 8 })
      .mockResolvedValueOnce({
        score: 4,
        rationale: "Generic CRUD -2 and staff-level requirements -3 reduce fit.",
        qualification: {
          pain: { value: true, note: "Some buyer pain is present." },
          buyer: { value: false, note: "No buyer signal." },
          fit: { value: false, note: "No stack overlap." },
          timing: { value: false, note: "No timing signal." },
        },
        role_track: "other",
        extracted: { company: "Acme AI" },
      });
    const callManagerReview = vi.fn(async () => ({
      verdict: "pass",
      rubric_scores: {
        evidence_quality: { pass: true, reason: "The revised result has math." },
      },
      fix_instructions: null,
    }));

    const result = await scoreLeadsJob(db as never, {
      callManagerReview,
      callScorerModel,
      now,
    });

    expect(result.itemsProcessed).toBe(1);
    expect(callScorerModel).toHaveBeenCalledTimes(2);
    expect(callScorerModel).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: scoreLead.id }),
      expect.stringContaining("rationale"),
    );
    expect(set).toHaveBeenCalledWith(expect.objectContaining({ stage: "nurture" }));
  });

  test("score-leads leaves the lead unscored when the manager rejects it", async () => {
    const eventValues = vi.fn(async () => undefined);
    const reviewValues = vi.fn(async () => undefined);
    const set = vi.fn(() => ({ where: vi.fn(async () => undefined) }));
    const now = new Date("2026-07-09T08:00:00.000Z");
    const scoreLead = {
      ...briefJobLead,
      locationType: "remote",
      roleTrack: "other",
      stage: "prospect",
      score: null,
      qualification: null,
      sequenceStep: 0,
      reviveCount: 0,
      nextTouchDate: null,
      reviveAt: null,
      compNote: null,
    };
    const db = {
      select: vi
        .fn()
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(
          selectBuilder([
            {
              id: "task-score-reject",
              leadId: scoreLead.id,
              reworkCount: 0,
              type: "score",
              status: "queued",
            },
          ]),
        )
        .mockReturnValueOnce(selectBuilder([scoreLead]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([])),
      insert: vi.fn((table) => {
        if (table === events) {
          return { values: eventValues };
        }

        if (table === reviews) {
          return { values: reviewValues };
        }

        throw new Error("unexpected insert table");
      }),
      update: vi.fn(() => ({ set })),
    };
    const callScorerModel = vi.fn(async () => ({
      score: 8,
      rationale: "Agents +3, MCP +2, TypeScript +1, FDE wording +1, seed stage +1.",
      qualification: {
        pain: { value: true, note: "Agent eval pain is explicit." },
        buyer: { value: true, note: "Founder-led company." },
        fit: { value: true, note: "TypeScript and Postgres overlap." },
        timing: { value: true, note: "Active hiring signal." },
      },
      role_track: "fde",
      extracted: { company: "Acme AI" },
    }));
    const callManagerReview = vi.fn(async () => ({
      verdict: "reject",
      rubric_scores: {
        evidence_quality: { pass: false, reason: "The source does not support the score." },
      },
      fix_instructions: null,
    }));

    const result = await scoreLeadsJob(db as never, {
      callManagerReview,
      callScorerModel,
      now,
    });

    expect(result.itemsProcessed).toBe(1);
    expect(eventValues).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalledWith(expect.objectContaining({ score: 8 }));
    expect(set).toHaveBeenCalledWith(expect.objectContaining({ status: "failed" }));
    expect(reviewValues).toHaveBeenCalledWith([
      expect.objectContaining({ verdict: "reject" }),
    ]);
  });

  test("cadence-tick persists a manager-approved draft for a due sequence step", async () => {
    const draftValues = vi.fn(async () => undefined);
    const reviewValues = vi.fn(async () => undefined);
    const set = vi.fn(() => ({ where: vi.fn(async () => undefined) }));
    const now = new Date("2026-07-09T08:00:00.000Z");
    const draftLead = {
      ...briefJobLead,
      locationType: "remote",
      roleTrack: "fde",
      stage: "in_sequence",
      score: 8,
      qualification: {
        pain: { value: true, note: "Agent eval pain." },
        buyer: { value: true, note: "Founder-led." },
        fit: { value: true, note: "TypeScript overlap." },
        timing: { value: true, note: "Hiring now." },
      },
      sequenceStep: 2,
      reviveCount: 0,
      nextTouchDate: now,
      reviveAt: null,
      compNote: null,
    };
    const db = {
      select: vi
        .fn()
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(
          selectBuilder([
            {
              id: "task-draft",
              leadId: draftLead.id,
              reworkCount: 0,
              type: "draft",
              status: "queued",
            },
          ]),
        )
        .mockReturnValueOnce(selectBuilder([draftLead]))
        .mockReturnValueOnce(
          selectBuilder([
            {
              leadId: draftLead.id,
              channel: "email",
              subject: "Earlier eval visibility idea",
              bodyFinal: "I sent a specific eval visibility idea.",
              sentAt: new Date("2026-07-06T12:00:00.000Z"),
            },
          ]),
        )
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([])),
      insert: vi.fn((table) => {
        if (table === reviews) {
          return { values: reviewValues };
        }

        if (table === drafts) {
          return { values: draftValues };
        }

        throw new Error("unexpected insert table");
      }),
      update: vi.fn(() => ({ set })),
    };
    const callDraftModel = vi.fn(async () => ({
      agentRunId: "agent-run-1",
      model: "openrouter/auto:worker",
      output: {
        subject: "A concrete eval visibility idea",
        body: "I kept thinking about the field-facing agent infrastructure role at Acme. I built a compact eval visibility prototype that could make buyer-facing demos easier to trust. Would Tue 10:30 or Wed 2:00 be useful to compare notes?",
      },
    }));
    const callManagerReview = vi.fn(async () => ({
      verdict: "pass",
      rubric_scores: {
        factuality: { pass: true, reason: "Claims stay within the supplied context." },
      },
      fix_instructions: null,
    }));

    const result = await cadenceTickJob(db as never, {
      callDraftModel,
      callManagerReview,
      now,
    });

    expect(result.itemsProcessed).toBe(1);
    expect(callDraftModel).toHaveBeenCalledWith(
      expect.objectContaining({
        lead: expect.objectContaining({ id: draftLead.id }),
        sequenceStep: 3,
      }),
      undefined,
    );
    expect(draftValues).toHaveBeenCalledWith([
      expect.objectContaining({
        leadId: draftLead.id,
        sequenceStep: 3,
        channel: "email",
        status: "pending_review",
        model: "openrouter/auto:worker",
        agentRunId: "agent-run-1",
      }),
    ]);
    expect(reviewValues).toHaveBeenCalledWith([
      expect.objectContaining({
        taskId: "task-draft",
        reviewerTier: "manager",
        verdict: "pass",
      }),
    ]);
    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({ status: "assigned" }),
    );
    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "assigned",
      }),
    );
    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "approved",
        outputRef: `draft:${draftLead.id}:3`,
      }),
    );
  });

  test("cadence-tick revives an eligible lost lead and queues a fresh score", async () => {
    const eventValues = vi.fn(async () => undefined);
    const taskValues = vi.fn(async () => undefined);
    const set = vi.fn(() => ({ where: vi.fn(async () => undefined) }));
    const now = new Date("2026-07-09T08:00:00.000Z");
    const revivedLead = {
      id: briefJobLead.id,
      stage: "closed_lost",
      score: 8,
      qualification: {
        pain: { value: true, note: "Agent eval pain." },
        buyer: { value: true, note: "Founder-led." },
        fit: { value: true, note: "TypeScript overlap." },
        timing: { value: true, note: "Hiring now." },
      },
      sequenceStep: 4,
      reviveCount: 0,
      nextTouchDate: null,
      reviveAt: new Date("2026-07-09T00:00:00.000Z"),
    };
    const db = {
      select: vi
        .fn()
        .mockReturnValueOnce(selectBuilder([revivedLead]))
        .mockReturnValueOnce(
          selectBuilder([
            {
              id: revivedLead.id,
              stage: "prospect",
              score: null,
              nextTouchDate: null,
              sequenceStep: 0,
              reviveAt: null,
            },
          ]),
        )
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([])),
      insert: vi.fn((table) => {
        if (table === events) {
          return { values: eventValues };
        }

        if (table === tasks) {
          return { values: taskValues };
        }

        throw new Error("unexpected insert table");
      }),
      update: vi.fn(() => ({ set })),
    };

    const result = await cadenceTickJob(db as never, { now });

    expect(result.itemsProcessed).toBe(2);
    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({
        stage: "prospect",
        score: null,
        reviveCount: 1,
      }),
    );
    expect(eventValues).toHaveBeenCalledWith([
      expect.objectContaining({
        leadId: revivedLead.id,
        type: "stage_change",
        metadata: expect.objectContaining({
          from: "closed_lost",
          to: "prospect",
          reason: "revive_due",
        }),
      }),
    ]);
    expect(taskValues).toHaveBeenCalledWith([
      expect.objectContaining({
        leadId: revivedLead.id,
        type: "research",
        status: "queued",
      }),
    ]);
  });

  test("daily-digest persists one manager narrative around live queue counts", async () => {
    const digestValues = vi.fn(async () => undefined);
    const set = vi.fn(() => ({ where: vi.fn(async () => undefined) }));
    const now = new Date("2026-07-09T14:00:00.000Z");
    const db = {
      select: vi
        .fn()
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([{ status: "pending_review" }]))
        .mockReturnValueOnce(selectBuilder([{ status: "queued" }]))
        .mockReturnValueOnce(
          selectBuilder([
            {
              direction: "outbound",
              sentAt: new Date("2026-07-09T08:00:00.000Z"),
            },
          ]),
        )
        .mockReturnValueOnce(
          selectBuilder([
            {
              type: "reply_detected",
              occurredAt: new Date("2026-07-09T09:00:00.000Z"),
            },
          ]),
        )
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([{ dailySendCap: 8 }])),
      insert: vi.fn((table) => {
        if (table === dailyDigests) {
          return { values: digestValues };
        }

        throw new Error("unexpected insert table");
      }),
      update: vi.fn(() => ({ set })),
    };
    const callDailyDigestModel = vi.fn(async () => ({
      narrative: "One draft is ready for review. One reply arrived today. Spend remains below budget.",
    }));

    const result = await dailyDigestJob(db as never, {
      callDailyDigestModel,
      now,
    });

    expect(result.itemsProcessed).toBe(1);
    expect(callDailyDigestModel).toHaveBeenCalledWith(
      expect.objectContaining({
        queue: expect.objectContaining({ pendingDrafts: 1, queued: 1 }),
        signals: expect.objectContaining({ replies: 1 }),
      }),
      undefined,
    );
    expect(digestValues).toHaveBeenCalledWith([
      expect.objectContaining({
        queueSummary: {
          approved: 0,
          attention: 0,
          pendingDrafts: 1,
          queued: 1,
        },
        generatedAt: now,
      }),
    ]);
    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({
        narrative: "One draft is ready for review. One reply arrived today. Spend remains below budget.",
        queueSummary: {
          approved: 0,
          attention: 0,
          pendingDrafts: 1,
          queued: 1,
        },
      }),
    );
  });

  test("daily-digest skips an existing digest date without another model call", async () => {
    const callDailyDigestModel = vi.fn();
    const db = {
      select: vi.fn(() =>
        selectBuilder([{ digestDate: new Date("2026-07-09T00:00:00.000Z") }]),
      ),
      insert: vi.fn(),
    };

    const result = await dailyDigestJob(db as never, {
      callDailyDigestModel,
      now: new Date("2026-07-09T14:00:00.000Z"),
    });

    expect(result).toEqual({
      itemsProcessed: 0,
      summary: "daily digest already exists",
    });
    expect(callDailyDigestModel).not.toHaveBeenCalled();
    expect(db.insert).not.toHaveBeenCalled();
  });

  test("daily-digest writes an honest deterministic fallback when the budget is exhausted", async () => {
    const digestValues = vi.fn(async () => undefined);
    const callDailyDigestModel = vi.fn();
    const db = {
      select: vi
        .fn()
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(
          selectBuilder([
            {
              costUsd: "10",
              createdAt: new Date("2026-07-09T08:00:00.000Z"),
            },
          ]),
        )
        .mockReturnValueOnce(selectBuilder([{ dailySendCap: 8 }])),
      insert: vi.fn(() => ({ values: digestValues })),
    };

    const result = await dailyDigestJob(db as never, {
      callDailyDigestModel,
      now: new Date("2026-07-09T14:00:00.000Z"),
    });

    expect(result.itemsProcessed).toBe(1);
    expect(callDailyDigestModel).not.toHaveBeenCalled();
    expect(digestValues).toHaveBeenCalledWith([
      expect.objectContaining({
        narrative: expect.stringContaining("Monthly model spend is $10.00"),
      }),
    ]);
  });

  test("build-briefs pauses when monthly LLM budget is reached", async () => {
    const values = vi.fn(async () => undefined);
    const db = {
      select: vi
        .fn()
        .mockReturnValueOnce(
          selectBuilder([
            {
              id: "8fcd6268-8fd6-4e7b-8772-1b9a102c3b46",
              stage: "replied",
              score: 9,
              nextTouchDate: null,
              sequenceStep: 1,
              reviveAt: null,
            },
          ]),
        )
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(
          selectBuilder([
            {
              costUsd: "10",
              createdAt: new Date(),
            },
          ]),
        )
        .mockReturnValueOnce(
          selectBuilder([
            {
              costUsd: "10",
              createdAt: new Date(),
            },
          ]),
        ),
      insert: vi.fn(() => ({ values })),
    };

    const result = await jobHandlers["build-briefs"](db as never);

    expect(result.itemsProcessed).toBe(0);
    expect(values).not.toHaveBeenCalled();
  });

  test("build-briefs queues watchout notes for replied leads with briefs", async () => {
    const values = vi.fn(async () => undefined);
    const db = {
      select: vi
        .fn()
        .mockReturnValueOnce(
          selectBuilder([
            {
              id: "8fcd6268-8fd6-4e7b-8772-1b9a102c3b46",
              stage: "replied",
              score: 9,
              nextTouchDate: null,
              sequenceStep: 1,
              reviveAt: null,
            },
          ]),
        )
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(
          selectBuilder([
            {
              leadId: "8fcd6268-8fd6-4e7b-8772-1b9a102c3b46",
            },
          ]),
        )
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([])),
      insert: vi.fn(() => ({ values })),
    };

    const result = await jobHandlers["build-briefs"](db as never);

    expect(result.itemsProcessed).toBe(1);
    expect(values).toHaveBeenCalledWith([
      expect.objectContaining({
        type: "watchout_note",
        status: "queued",
        assignedTier: "worker",
      }),
    ]);
  });

  test("build-briefs processes queued brief tasks into brief artifacts", async () => {
    const taskValues = vi.fn(async () => undefined);
    const briefValues = vi.fn(async () => undefined);
    const noteValues = vi.fn(async () => undefined);
    const set = vi.fn(() => ({ where: vi.fn(async () => undefined) }));
    const now = new Date("2026-07-09T08:00:00.000Z");
    const db = {
      select: vi
        .fn()
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(
          selectBuilder([
            {
              id: "task-brief-1",
              leadId: briefJobLead.id,
              type: "brief",
              status: "queued",
            },
            {
              id: "task-brief-2",
              leadId: briefJobLead.id,
              type: "brief",
              status: "queued",
            },
          ]),
        )
        .mockReturnValueOnce(selectBuilder([briefJobLead]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([])),
      insert: vi.fn((table) => {
        if (table === briefs) {
          return { values: briefValues };
        }

        if (table === notes) {
          return { values: noteValues };
        }

        if (table === tasks) {
          return { values: taskValues };
        }

        throw new Error("unexpected insert table");
      }),
      update: vi.fn(() => ({ set })),
    };
    const buildResearchPacket = vi.fn(async () => ({
      lead: briefJobLead,
      sources: [
        {
          kind: "website" as const,
          url: "https://acme.example",
          snippet: "Acme builds eval tooling.",
        },
        {
          kind: "hn_mention" as const,
          url: "https://news.ycombinator.com/item?id=1",
          snippet: "HN mentions Acme hiring.",
        },
      ],
      generatedAt: now.toISOString(),
    }));
    const callBriefModel = vi.fn(async () => ({
      body_md: validBriefBody,
      sources: ["https://acme.example", "https://news.ycombinator.com/item?id=1"],
    }));

    const result = await buildBriefsJob(db as never, {
      buildResearchPacket,
      callBriefModel,
      now,
    });

    expect(result.itemsProcessed).toBe(2);
    expect(briefValues).toHaveBeenCalledWith([
      expect.objectContaining({
        leadId: briefJobLead.id,
        bodyMd: validBriefBody,
        sources: ["https://acme.example", "https://news.ycombinator.com/item?id=1"],
        generatedAt: now,
        stale: false,
      }),
    ]);
    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "produced",
        outputRef: `brief:${briefJobLead.id}`,
      }),
    );
    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "resolved",
        outputRef: `brief:${briefJobLead.id}`,
      }),
    );
    expect(callBriefModel).toHaveBeenCalledTimes(1);
    expect(taskValues).not.toHaveBeenCalled();
    expect(noteValues).not.toHaveBeenCalled();
  });

  test("build-briefs processes queued watchout tasks into ai_watchout notes", async () => {
    const taskValues = vi.fn(async () => undefined);
    const briefValues = vi.fn(async () => undefined);
    const noteOnConflictDoNothing = vi.fn(async () => undefined);
    const noteValues = vi.fn(() => ({ onConflictDoNothing: noteOnConflictDoNothing }));
    const set = vi.fn(() => ({ where: vi.fn(async () => undefined) }));
    const now = new Date("2026-07-09T08:00:00.000Z");
    const db = {
      select: vi
        .fn()
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(
          selectBuilder([
            {
              id: "task-watchout",
              leadId: briefJobLead.id,
              type: "watchout_note",
              status: "queued",
            },
          ]),
        )
        .mockReturnValueOnce(selectBuilder([briefJobLead]))
        .mockReturnValueOnce(
          selectBuilder([
            {
              leadId: briefJobLead.id,
              bodyMd: validBriefBody,
              sources: [
                "https://acme.example",
                "https://news.ycombinator.com/item?id=1",
              ],
              generatedAt: now,
            },
          ]),
        )
        .mockReturnValueOnce(selectBuilder([])),
      insert: vi.fn((table) => {
        if (table === briefs) {
          return { values: briefValues };
        }

        if (table === notes) {
          return { values: noteValues };
        }

        if (table === tasks) {
          return { values: taskValues };
        }

        throw new Error("unexpected insert table");
      }),
      update: vi.fn(() => ({ set })),
    };
    const callWatchoutModel = vi.fn(async () => ({
      body: ["- Check comp clarity", "- Confirm applied AI ownership"].join("\n"),
    }));

    const result = await buildBriefsJob(db as never, {
      callWatchoutModel,
      now,
    });

    expect(result.itemsProcessed).toBe(1);
    expect(noteValues).toHaveBeenCalledWith([
      {
        leadId: briefJobLead.id,
        author: "agent",
        kind: "ai_watchout",
        body: "- Check comp clarity\n- Confirm applied AI ownership",
      },
    ]);
    expect(noteOnConflictDoNothing).toHaveBeenCalledWith(
      expect.objectContaining({ target: notes.leadId, where: expect.anything() }),
    );
    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "produced",
        outputRef: `note:${briefJobLead.id}`,
      }),
    );
    expect(taskValues).not.toHaveBeenCalled();
    expect(briefValues).not.toHaveBeenCalled();
  });

  test("build-briefs honors watchout model skip output", async () => {
    const taskValues = vi.fn(async () => undefined);
    const briefValues = vi.fn(async () => undefined);
    const noteValues = vi.fn(async () => undefined);
    const set = vi.fn(() => ({ where: vi.fn(async () => undefined) }));
    const now = new Date("2026-07-09T08:00:00.000Z");
    const db = {
      select: vi
        .fn()
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(
          selectBuilder([
            {
              id: "task-watchout",
              leadId: briefJobLead.id,
              type: "watchout_note",
              status: "queued",
            },
          ]),
        )
        .mockReturnValueOnce(selectBuilder([briefJobLead]))
        .mockReturnValueOnce(
          selectBuilder([
            {
              leadId: briefJobLead.id,
              bodyMd: validBriefBody,
              sources: [
                "https://acme.example",
                "https://news.ycombinator.com/item?id=1",
              ],
              generatedAt: now,
            },
          ]),
        )
        .mockReturnValueOnce(selectBuilder([])),
      insert: vi.fn((table) => {
        if (table === briefs) {
          return { values: briefValues };
        }

        if (table === notes) {
          return { values: noteValues };
        }

        if (table === tasks) {
          return { values: taskValues };
        }

        throw new Error("unexpected insert table");
      }),
      update: vi.fn(() => ({ set })),
    };
    const callWatchoutModel = vi.fn(async () => ({
      skip: true,
      reason: "ai_watchout note already exists",
    }));

    const result = await buildBriefsJob(db as never, {
      callWatchoutModel,
      now,
    });

    expect(result.itemsProcessed).toBe(1);
    expect(noteValues).not.toHaveBeenCalled();
    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "resolved",
        outputRef: `note:existing:${briefJobLead.id}`,
      }),
    );
    expect(taskValues).not.toHaveBeenCalled();
    expect(briefValues).not.toHaveBeenCalled();
  });

  test("build-briefs does not duplicate ai_watchout notes for duplicate queued tasks", async () => {
    const taskValues = vi.fn(async () => undefined);
    const briefValues = vi.fn(async () => undefined);
    const noteValues = vi.fn(async () => undefined);
    const set = vi.fn(() => ({ where: vi.fn(async () => undefined) }));
    const now = new Date("2026-07-09T08:00:00.000Z");
    const db = {
      select: vi
        .fn()
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(
          selectBuilder([
            {
              id: "task-watchout-1",
              leadId: briefJobLead.id,
              type: "watchout_note",
              status: "queued",
            },
            {
              id: "task-watchout-2",
              leadId: briefJobLead.id,
              type: "watchout_note",
              status: "queued",
            },
          ]),
        )
        .mockReturnValueOnce(selectBuilder([briefJobLead]))
        .mockReturnValueOnce(
          selectBuilder([
            {
              leadId: briefJobLead.id,
              bodyMd: validBriefBody,
              sources: [
                "https://acme.example",
                "https://news.ycombinator.com/item?id=1",
              ],
              generatedAt: now,
            },
          ]),
        )
        .mockReturnValueOnce(selectBuilder([])),
      insert: vi.fn((table) => {
        if (table === briefs) {
          return { values: briefValues };
        }

        if (table === notes) {
          return { values: noteValues };
        }

        if (table === tasks) {
          return { values: taskValues };
        }

        throw new Error("unexpected insert table");
      }),
      update: vi.fn(() => ({ set })),
    };
    const callWatchoutModel = vi.fn(async () => ({
      body: "- Check comp clarity",
    }));

    const result = await buildBriefsJob(db as never, {
      callWatchoutModel,
      now,
    });

    expect(result.itemsProcessed).toBe(2);
    expect(callWatchoutModel).toHaveBeenCalledTimes(1);
    expect(noteValues).toHaveBeenCalledTimes(1);
    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "produced",
        outputRef: `note:${briefJobLead.id}`,
      }),
    );
    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "resolved",
        outputRef: `note:existing:${briefJobLead.id}`,
      }),
    );
    expect(taskValues).not.toHaveBeenCalled();
    expect(briefValues).not.toHaveBeenCalled();
  });

  test("weekly-review claims and honestly flags a task when the model key is absent", async () => {
    const inserts: unknown[] = [];
    const db = {
      select: vi.fn(() => selectBuilder([])),
      insert: vi.fn(() => ({
        values: (value: unknown) => {
          inserts.push(value);
          return { returning: vi.fn(async () => [{ id: "weekly-task" }]) };
        },
      })),
      update: vi.fn(() => ({
        set: vi.fn(() => ({
          where: vi.fn(() => ({ returning: vi.fn(async () => [{ id: "weekly-task" }]) })),
        })),
      })),
    };
    const oldKey = process.env.OPENROUTER_API_KEY;
    delete process.env.OPENROUTER_API_KEY;
    try {
      const result = await jobHandlers["weekly-review"](db as never);
      expect(result.itemsProcessed).toBe(1);
      expect(inserts).toEqual(expect.arrayContaining([
        expect.objectContaining({ status: "failed", job: "weekly-review" }),
        expect.objectContaining({ verdict: "escalate" }),
      ]));
    } finally {
      if (oldKey) process.env.OPENROUTER_API_KEY = oldKey;
    }
  });

  test("weekly-review does not duplicate an existing period artifact or claimed task", async () => {
    const now = new Date("2026-07-09T12:00:00.000Z");
    const artifactDb = { select: vi.fn(() => selectBuilder([{ kind: "director_report", periodStart: new Date("2026-07-06"), periodEnd: new Date("2026-07-12") }])), insert: vi.fn() };
    await expect(weeklyReviewJob(artifactDb as never, { now })).resolves.toEqual({ itemsProcessed: 0, summary: "weekly Director report already exists for this period" });
    expect(artifactDb.insert).not.toHaveBeenCalled();
    expect(now).toBeInstanceOf(Date);
  });

  test("weekly-review gives the Director persisted golden-eval evidence", async () => {
    const now = new Date("2026-07-08T12:00:00.000Z");
    const insertValues = vi.fn(() => ({ returning: vi.fn(async () => [{ id: "weekly-task" }]) }));
    const taskSet = vi.fn(() => ({ where: vi.fn(() => ({ returning: vi.fn(async () => [{ id: "weekly-task" }]) })) }));
    const db = {
      select: vi.fn()
        .mockReturnValueOnce(selectBuilder([
          {
            kind: "golden_eval",
            payload: {
              managerVerdict: "pass",
              passRate: 0.5,
              passed: 1,
              results: [
                { agent: "scorer", fixtureId: "score-1", passed: true, reason: "matched" },
                { agent: "drafter", fixtureId: "draft-1", passed: false, reason: "too long" },
              ],
              total: 2,
            },
            periodStart: new Date("2026-07-07"),
            periodEnd: new Date("2026-07-07"),
          },
        ]))
        .mockReturnValueOnce(selectBuilder([{ stage: "prospect" }]))
        .mockReturnValueOnce(selectBuilder([{ leadId: "lead-1", templateKey: "step-1", sentAt: now }]))
        .mockReturnValueOnce(selectBuilder([{ leadId: "lead-1", type: "reply_detected", occurredAt: now }]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([]))
        .mockReturnValueOnce(selectBuilder([])),
      insert: vi.fn(() => ({ values: insertValues })),
      update: vi.fn(() => ({ set: taskSet })),
    };
    const callDirectorModel = vi.fn(async () => ({
      summary: "Replies are improving.",
      working: ["Specific step-one hooks"],
      leaking: ["Too few qualified leads"],
      recommendations: [],
    }));

    await expect(weeklyReviewJob(db as never, { now, callDirectorModel })).resolves.toEqual(
      expect.objectContaining({ itemsProcessed: 1 }),
    );
    expect(callDirectorModel).toHaveBeenCalledWith(
      expect.objectContaining({
        goldenEval: "50.0% pass rate, regression: no",
        bestTemplate: "step-1: 100.0% replies",
      }),
    );
  });

  test("golden-eval queues one worker task", async () => {
    const values = vi.fn(async () => undefined);
    const db = {
      select: vi.fn(() => selectBuilder([])),
      insert: vi.fn(() => ({ values })),
    };

    const result = await jobHandlers["golden-eval"](db as never);

    expect(result.itemsProcessed).toBe(1);
    expect(values).toHaveBeenCalledWith([
      expect.objectContaining({
        type: "golden_eval",
        leadId: null,
        assignedTier: "worker",
        status: "queued",
      }),
    ]);
  });
});
