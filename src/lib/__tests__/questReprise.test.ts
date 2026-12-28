import { describe, expect, it } from "vitest";
import { carrierValue, parseCarrier, repriseErrorKey, repriseReady } from "@/lib/questReprise";
import { hasKey, flatten } from "@/i18n/audit";
import fr from "@/i18n/fr.json";

describe("reprise d'une quête", () => {
  it("garde le porteur choisi, et revient à la personne si la valeur est inconnue", () => {
    expect(parseCarrier(carrierValue({ type: "GUILD", id: "g1" }))).toEqual({ type: "GUILD", id: "g1" });
    expect(parseCarrier("COMPANY:c1")).toEqual({ type: "COMPANY", id: "c1" });
    for (const v of ["USER", "GUILD", "GUILD:", "QUEST:q1", ""]) expect(parseCarrier(v)).toEqual({ type: "USER" });
  });

  it("demande un titre, un territoire et ce qui change", () => {
    const ok = { title: "Jardin", whatChanges: "En ville", territoryId: "t1" };
    expect(repriseReady(ok)).toBe(true);
    expect(repriseReady({ ...ok, title: " a " })).toBe(false);
    expect(repriseReady({ ...ok, whatChanges: "  " })).toBe(false);
    expect(repriseReady({ ...ok, territoryId: null })).toBe(false);
  });

  it("traduit chaque refus de la base", () => {
    const keys = flatten(fr as Record<string, unknown>);
    for (const code of ["not_open", "title", "what_changes", "territory", "carrier", "daily_limit"]) {
      expect(hasKey(keys, repriseErrorKey(`quest_reprise.${code}`)!)).toBe(true);
    }
    expect(repriseErrorKey("plan_limit_reached")).toBeNull();
  });
});
