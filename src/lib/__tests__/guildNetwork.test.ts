import { describe, expect, it } from "vitest";
import { groupGuildNetwork, networkEntityPath, type GuildNetworkRow } from "@/lib/guildNetwork";

const row = (r: Partial<GuildNetworkRow>): GuildNetworkRow => ({
  section: "member", relation: "member", entity_type: "GUILD", entity_id: "g1", name: "RaYonne", logo_url: null, kind: null,
  awaiting_claim: false, link_status: "validated", quest_id: null, quest_title: null, via: null, ...r,
});

describe("groupGuildNetwork", () => {
  it("range chaque structure dans sa section, sections vides omises", () => {
    const { sections, structureCount } = groupGuildNetwork([
      row({ section: "holder", relation: "holder", entity_type: "COMPANY", entity_id: "c1", name: "Association ETRE" }),
      row({}),
      row({ section: "territorial", relation: "territorial_support", entity_type: "TERRITORY", entity_id: "t1", name: "Yonne" }),
    ]);
    expect(sections.map((s) => s.key)).toEqual(["holder", "member", "territorial"]);
    expect(structureCount).toBe(3);
  });

  it("une structure nommée plusieurs fois n'a qu'une carte, avec un rôle par lien", () => {
    const { sections, structureCount } = groupGuildNetwork([
      row({ section: "partner", relation: "partner", quest_id: "q1", quest_title: "École", via: "own_quest" }),
      row({ section: "partner", relation: "partner", quest_id: "q2", quest_title: "Forêt", via: "their_quest" }),
      row({ section: "partner", relation: "partnership" }),
      row({ section: "partner", relation: "partner", quest_id: "q1", quest_title: "École", via: "own_quest" }),
    ]);
    expect(structureCount).toBe(1);
    expect(sections).toHaveLength(1);
    const card = sections[0].items[0];
    expect(card.section).toBe("partner");
    expect(card.roles.map((r) => `${r.relation}:${r.questId ?? "-"}:${r.via ?? "-"}`)).toEqual([
      "partnership:-:-", "partner:q1:own_quest", "partner:q2:their_quest",
    ]);
    expect(card.canJoinNetwork).toBe(true);
  });

  it("un membre du réseau aussi partenaire d'une quête reste dans les membres, sans bouton d'ajout", () => {
    const { sections } = groupGuildNetwork([
      row({ section: "partner", relation: "funder", quest_id: "q1", quest_title: "École", via: "own_quest" }),
      row({ section: "member", relation: "member" }),
    ]);
    expect(sections.map((s) => s.key)).toEqual(["member"]);
    expect(sections[0].items[0].roles.map((r) => r.relation)).toEqual(["member", "funder"]);
    expect(sections[0].items[0].canJoinNetwork).toBe(false);
  });

  it("marque une fiche sans gestionnaire « à confirmer »", () => {
    const { sections } = groupGuildNetwork([
      row({ entity_type: "COMPANY", entity_id: "c9", name: "Ferme Vivante 89.10", awaiting_claim: true, link_status: "unconfirmed" }),
    ]);
    expect(sections[0].items[0].toConfirm).toBe(true);
    expect(sections[0].items[0].roles[0].unconfirmed).toBe(false);
  });

  it("marque « non confirmé » le lien d'une quête vers une fiche sans gestionnaire, pas les autres", () => {
    const { sections } = groupGuildNetwork([
      row({ section: "partner", relation: "place_concerned", entity_id: "g7", name: "Lieu importé", quest_id: "q1", quest_title: "École", via: "own_quest", link_status: "unconfirmed" }),
      row({ section: "partner", relation: "funder", entity_id: "g7", name: "Lieu importé", quest_id: "q2", quest_title: "Forêt", via: "their_quest" }),
    ]);
    expect(sections[0].items[0].roles.map((r) => `${r.relation}:${r.unconfirmed}`)).toEqual(["place_concerned:true", "funder:false"]);
  });

  it("regroupe les personnes des quêtes et écarte les membres déjà listés", () => {
    const person = (id: string, quest: string, name = id) =>
      row({ section: "person", relation: "contributeur", entity_type: "USER", entity_id: id, name, quest_id: quest, quest_title: `Quête ${quest}`, via: "own_quest" });
    const { people, structureCount } = groupGuildNetwork([person("u2", "q1", "Zoé"), person("u2", "q2", "Zoé"), person("u1", "q1", "Anne"), person("m1", "q1")], ["m1"]);
    expect(structureCount).toBe(0);
    expect(people.map((p) => `${p.name}:${p.quests.map((q) => q.id).join("+")}`)).toEqual(["Anne:q1", "Zoé:q1+q2"]);
  });

  it("donne l'adresse de chaque structure", () => {
    expect(networkEntityPath("COMPANY", "c1")).toBe("/companies/c1");
    expect(networkEntityPath("GUILD", "g1")).toBe("/guilds/g1");
    expect(networkEntityPath("TERRITORY", "t1")).toBe("/territories/t1");
  });
});
