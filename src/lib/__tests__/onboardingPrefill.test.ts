import { describe, expect, it } from "vitest";
import { affiliationsToPrefill } from "@/lib/onboardingPrefill";

describe("affiliationsToPrefill", () => {
  it("propose les appartenances déclarées, une fois, sans les refusées ni celles déjà membres", () => {
    expect(affiliationsToPrefill([
      { entity_type: "GUILD", entity_id: "lieu", status: "validated" },
      { entity_type: "GUILD", entity_id: "lieu", status: "pending" }, // même lieu dans une autre guilde
      { entity_type: "COMPANY", entity_id: "asso", status: "pending" },
      { entity_type: "COMPANY", entity_id: "refusee", status: "refused" },
      { entity_type: "GUILD", entity_id: "deja", status: "validated" },
    ], { guilds: ["deja"], companies: [] })).toEqual([
      { id: "lieu", type: "GUILD" },
      { id: "asso", type: "COMPANY" },
    ]);
  });
});
