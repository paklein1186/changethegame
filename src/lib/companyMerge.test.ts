import { describe, expect, it } from "vitest";
import { blockingCompanies, defaultKeepId, groupDuplicates, summarizeMerge, type DuplicateCompanyRow } from "./companyMerge";

const row = (over: Partial<DuplicateCompanyRow>): DuplicateCompanyRow => ({
  group_key: "name:makesense", reason: "name", id: "a", name: "makesense", created_at: "2026-12-13T01:56:00Z",
  logo_url: null, website_url: null, member_count: 0, topic_count: 0, has_money_refs: false, money_ref: null, ...over,
});

describe("defaultKeepId", () => {
  it("garde la fiche qui a le plus de membres", () => {
    expect(defaultKeepId([
      row({ id: "a", member_count: 1, created_at: "2026-12-13T01:56:00Z" }),
      row({ id: "b", member_count: 3, created_at: "2026-12-13T01:56:18Z" }),
    ])).toBe("b");
  });
  it("à membres égaux, la plus ancienne", () => {
    expect(defaultKeepId([
      row({ id: "c", created_at: "2026-12-13T01:56:18Z" }),
      row({ id: "b", created_at: "2026-12-13T01:56:09Z" }),
      row({ id: "a", created_at: "2026-12-13T01:56:00Z" }),
    ])).toBe("a");
  });
  it("rien à garder dans un groupe vide", () => {
    expect(defaultKeepId([])).toBeNull();
  });
});

describe("groupDuplicates", () => {
  it("range les lignes par groupe et écarte un groupe d'une seule fiche", () => {
    const groups = groupDuplicates([
      row({ id: "a" }), row({ id: "b" }),
      row({ group_key: "site:x.org", reason: "site", id: "c" }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].companies.map((c) => c.id)).toEqual(["a", "b"]);
  });
});

describe("blockingCompanies", () => {
  it("ignore l'argent de la fiche gardée, pas celui des autres", () => {
    const companies = [row({ id: "a", has_money_refs: true }), row({ id: "b" }), row({ id: "c", has_money_refs: true, money_ref: "bookings.company_id" })];
    expect(blockingCompanies(companies, "a").map((c) => c.id)).toEqual(["c"]);
    expect(blockingCompanies(companies, "c").map((c) => c.id)).toEqual(["a"]);
  });
});

describe("summarizeMerge", () => {
  it("additionne les fiches fusionnées et classe les tables", () => {
    const s = summarizeMerge({
      kept: "a", dropped: ["b", "c"],
      counts: {
        b: { company_topics: { moved: 0, removed: 2, left: 0 }, follows: { moved: 3, removed: 0, left: 0 }, "entity_roles.merged": 1 },
        c: { company_topics: { moved: 1, removed: 1, left: 0 }, follows: { moved: 1, removed: 0, left: 0 }, capabilities: { moved: 0, removed: 0, left: 2 } },
      },
    });
    expect(s).toEqual({ moved: 5, removed: 4, left: 2, tables: [["follows", 4], ["company_topics", 1]] });
  });
});
