import { describe, expect, it } from "vitest";
import {
  MAX_COLLEGE_SEATS,
  canChangeNow,
  collegeSelectionProblem,
  collegeServerError,
  diffColleges,
  filterHouses,
  parseCollegeHolders,
  seatsLeft,
} from "@/lib/colleges";

const NOW = new Date("2027-03-01T12:00:00Z");

describe("colleges", () => {
  it("trois sièges par sociétaire", () => {
    expect(MAX_COLLEGE_SEATS).toBe(3);
    expect(seatsLeft(0)).toBe(3);
    expect(seatsLeft(2)).toBe(1);
    expect(seatsLeft(3)).toBe(0);
    expect(seatsLeft(5)).toBe(0);
  });

  it("calcule les maisons ajoutées et retirées", () => {
    expect(diffColleges(["a", "b"], ["b", "c"])).toEqual({ added: ["c"], removed: ["a"] });
    expect(diffColleges([], ["a"])).toEqual({ added: ["a"], removed: [] });
    expect(diffColleges(["a"], ["a"])).toEqual({ added: [], removed: [] });
  });

  it("un changement attend la date du prochain changement", () => {
    expect(canChangeNow(null, NOW)).toBe(true);
    expect(canChangeNow("2027-02-28T00:00:00Z", NOW)).toBe(true);
    expect(canChangeNow("2027-03-01T12:00:00Z", NOW)).toBe(true);
    expect(canChangeNow("2027-06-01T00:00:00Z", NOW)).toBe(false);
  });

  it("premier choix libre, place libre remplie sans attendre, retrait refusé avant l'année", () => {
    const later = "2028-01-01T00:00:00Z";
    expect(collegeSelectionProblem([], ["a", "b", "c"], null, NOW)).toBeNull();
    expect(collegeSelectionProblem(["a"], ["a", "b"], later, NOW)).toBeNull();
    expect(collegeSelectionProblem(["a", "b"], ["a", "c"], later, NOW)).toBe("too_soon");
    expect(collegeSelectionProblem(["a", "b"], ["a", "c"], "2027-01-01T00:00:00Z", NOW)).toBeNull();
    expect(collegeSelectionProblem([], ["a", "b", "c", "d"], null, NOW)).toBe("too_many");
  });

  it("cherche une maison sans tenir compte des accents", () => {
    const houses = [
      { id: "1", name: "Énergie", slug: "energie" },
      { id: "2", name: "Santé", slug: "sante" },
      { id: "3", name: "House of Sound", slug: "house-of-sound" },
    ];
    expect(filterHouses(houses, "ener").map((h) => h.id)).toEqual(["1"]);
    expect(filterHouses(houses, "SANTE").map((h) => h.id)).toEqual(["2"]);
    expect(filterHouses(houses, "  ")).toHaveLength(3);
    expect(filterHouses(houses, "son", (h) => (h.id === "3" ? "Maison du son" : h.name)).map((h) => h.id)).toEqual(["3"]);
  });

  it("reconnaît les erreurs de la base", () => {
    expect(collegeServerError("college_too_soon")).toBe("college_too_soon");
    expect(collegeServerError('error: college_no_share')).toBe("college_no_share");
    expect(collegeServerError("permission denied")).toBeNull();
    expect(collegeServerError(undefined)).toBeNull();
  });

  it("lit la réponse de my_college_seats", () => {
    expect(parseCollegeHolders(null)).toEqual([]);
    const [h] = parseCollegeHolders([
      { kind: "company", company_id: "c", company_name: "Coop", shares: 1, can_manage: true, next_change_at: null, seats: [] },
    ]);
    expect(h.kind).toBe("company");
    expect(h.can_manage).toBe(true);
    expect(h.members).toBeNull();
    expect(h.designated_user_id).toBeNull();
  });
});
