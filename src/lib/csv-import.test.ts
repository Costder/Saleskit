import { describe, expect, test } from "vitest";
import { parseCsvLeadCandidates } from "./csv-import";

describe("csv lead import", () => {
  test("parses common header aliases into lead candidates", () => {
    const [candidate] = parseCsvLeadCandidates([
      "Company,Title,URL,Company Domain,Contact Email,Location,Source Ref",
      "OpenAI,Forward Deployed Engineer,https://jobs.openai.com/123,openai.com,recruiting@openai.com,Remote,job-123",
    ].join("\n"));

    expect(candidate).toEqual({
      company: "OpenAI",
      roleTitle: "Forward Deployed Engineer",
      source: "csv",
      sourceRef: "job-123",
      sourceUrl: "https://jobs.openai.com/123",
      companyDomain: "openai.com",
      contactEmail: "recruiting@openai.com",
      contactName: null,
      contactRole: null,
      contactXHandle: null,
      contactLinkedinUrl: null,
      compNote: null,
      officialApplyUrl: null,
      roleTrack: "fde",
      locationType: "remote",
    });
  });

  test("derives a stable sourceRef fallback when source_ref is absent", () => {
    const [first] = parseCsvLeadCandidates([
      "company,role_title,url",
      "OpenAI,Software Engineer,https://jobs.openai.com/123",
    ].join("\n"));
    const [second] = parseCsvLeadCandidates([
      "company,role_title,url",
      " OpenAI , Software Engineer , https://jobs.openai.com/123 ",
    ].join("\n"));

    expect(first.sourceRef).toBe(second.sourceRef);
    expect(first.sourceRef).toMatch(/^[a-f0-9]{16}$/);
  });

  test("rejects rows missing a required company or role", () => {
    expect(() =>
      parseCsvLeadCandidates([
        "company,title,url",
        ",Software Engineer,https://jobs.openai.com/123",
      ].join("\n")),
    ).toThrow("CSV row 2: company is required");

    expect(() =>
      parseCsvLeadCandidates([
        "company,title,url",
        "OpenAI,,https://jobs.openai.com/123",
      ].join("\n")),
    ).toThrow("CSV row 2: roleTitle is required");
  });

  test("normalizes location and role track conservatively", () => {
    const [remoteSwe, phoenixFde] = parseCsvLeadCandidates([
      "company,role_title,url,location,source_ref",
      "OpenAI,Senior Software Engineer,https://jobs.openai.com/123,Remote,remote-1",
      "Mercor,Forward Deployed Engineer,https://jobs.mercor.com/456,Phoenix, phoenix-1",
    ].join("\n"));

    expect(remoteSwe.roleTrack).toBe("swe");
    expect(remoteSwe.locationType).toBe("remote");
    expect(phoenixFde.roleTrack).toBe("fde");
    expect(phoenixFde.locationType).toBe("phoenix");
  });
});
