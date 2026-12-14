import { describe, expect, it } from "vitest";
import { entitySideActionLabel, entitySideActions, publicQuestLinks, questEntityPath, type QuestEntityLink } from "@/lib/questLinks";

const link = (l: Partial<QuestEntityLink>): QuestEntityLink => ({
  link_id: "l1", quest_id: "q1", quest_title: "École", entity_type: "COMPANY", entity_id: "c1", name: "Ferme",
  logo_url: null, link_type: "partner", state: "validated", requested_by: "guild", created_at: "2026-12-14T00:00:00Z", ...l,
});

describe("publicQuestLinks", () => {
  it("montre les liens validés puis les non confirmés, jamais une demande en attente", () => {
    const rows = [
      link({ link_id: "a", name: "Zéphyr", state: "unconfirmed" }),
      link({ link_id: "b", name: "Coopérative", state: "pending" }),
      link({ link_id: "c", name: "Atelier", state: "unconfirmed" }),
      link({ link_id: "d", name: "Ressourcerie", state: "validated" }),
      link({ link_id: "e", name: "Bois", state: "suspended" }),
      link({ link_id: "f", name: "Fini", state: "ended" }),
    ];
    expect(publicQuestLinks(rows).map((l) => `${l.name}:${l.state}`)).toEqual([
      "Ressourcerie:validated", "Atelier:unconfirmed", "Zéphyr:unconfirmed",
    ]);
  });
});

describe("entitySideActions", () => {
  it("une proposition de la quête s'accepte ou se refuse", () => {
    const l = link({ state: "pending", requested_by: "guild" });
    expect(entitySideActions(l)).toEqual(["accept", "remove"]);
    expect(entitySideActions(l).map((a) => entitySideActionLabel(l, a))).toEqual(["accept", "decline"]);
  });

  it("sa propre demande s'annule seulement", () => {
    const l = link({ state: "pending", requested_by: "entity" });
    expect(entitySideActions(l)).toEqual(["remove"]);
    expect(entitySideActionLabel(l, "remove")).toBe("withdraw");
  });

  it("un lien validé se retire", () => {
    const l = link({ state: "validated" });
    expect(entitySideActions(l)).toEqual(["remove"]);
    expect(entitySideActionLabel(l, "remove")).toBe("remove");
  });

  it("un lien non confirmé n'a encore personne pour décider, un lien suspendu reste à la guilde", () => {
    expect(entitySideActions(link({ state: "unconfirmed" }))).toEqual([]);
    expect(entitySideActions(link({ state: "suspended" }))).toEqual([]);
    expect(entitySideActions(link({ state: "ended" }))).toEqual([]);
  });
});

describe("questEntityPath", () => {
  it("mène à la fiche de la guilde ou de l'organisation", () => {
    expect(questEntityPath("GUILD", "g1")).toBe("/guilds/g1");
    expect(questEntityPath("COMPANY", "c1")).toBe("/companies/c1");
  });
});
