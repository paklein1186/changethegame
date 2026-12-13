import { describe, expect, it } from "vitest";
import { arrangeByDomain, groupReady, NEW_DOMAIN } from "../capabilityDomains";

describe("capability domains", () => {
  it("puts each skill under its domain and keeps the others apart", () => {
    const caps = [
      { id: "d1", is_domain: true },
      { id: "a", domain_id: "d1" },
      { id: "b", domain_id: "d1" },
      { id: "c" },
      { id: "e", domain_id: "gone" },
    ];
    const { domains, loose } = arrangeByDomain(caps);
    expect(domains.map((d) => [d.domain.id, d.members.map((m) => m.id)])).toEqual([["d1", ["a", "b"]]]);
    expect(loose.map((c) => c.id)).toEqual(["c", "e"]);
  });

  it("finds members pointing to any line of a domain shown once in two languages", () => {
    const { domains } = arrangeByDomain([{ id: "d1", ids: ["d1", "d1en"], is_domain: true }, { id: "a", domain_id: "d1en" }]);
    expect(domains[0].members.map((m) => m.id)).toEqual(["a"]);
  });

  it("knows when a group can be applied", () => {
    expect(groupReady({ mode: "merge", size: 2, name: "", target: NEW_DOMAIN })).toBe(true);
    expect(groupReady({ mode: "domain", size: 2, name: " ", target: NEW_DOMAIN })).toBe(false);
    expect(groupReady({ mode: "domain", size: 2, name: "Stratégie", target: NEW_DOMAIN })).toBe(true);
    expect(groupReady({ mode: "domain", size: 1, name: "", target: "d1" })).toBe(true);
  });
});
