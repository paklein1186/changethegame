import { describe, expect, it } from "vitest";
import { contractSignatoryIds } from "./contractSignatories";

describe("contractSignatoryIds", () => {
  it("garde les membres actifs, contributeur et plus, sans doublon", () => {
    const now = Date.parse("2026-12-08T12:00:00Z");
    expect(contractSignatoryIds([
      { user_id: "a", status: "ACCEPTED", access_level: "contributeur" },
      { user_id: "b", status: "ACCEPTED", access_level: "suivi" },
      { user_id: "c", status: "PENDING", access_level: "equipe" },
      { user_id: "d", status: "ACCEPTED", access_level: null },
      { user_id: "e", status: "ACCEPTED", access_level: "lead", ends_at: "2026-12-01T00:00:00Z" },
      { user_id: "a", status: "ACTIVE", access_level: "equipe" },
      { user_id: "f", status: "INVITED", access_level: "contributeur" },
    ], now)).toEqual(["a", "d"]);
    expect(contractSignatoryIds(null)).toEqual([]);
  });
});
