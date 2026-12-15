import { describe, expect, it } from "vitest";
import { needsScope, paramsForScope, selectNeedsForMe, type ForMeMatch } from "../needsForMe";

const ME = "u1";
const match = (id: string, quest: string, need: string, extra: Partial<ForMeMatch> = {}): ForMeMatch => ({
  match_id: id,
  direction: "you_can_help",
  quest_id: quest,
  quest_title: `Quête ${quest}`,
  need_label: need,
  need_kind: "explicit",
  need_category: "SKILLS",
  helper_type: "profile",
  helper_id: ME,
  capability_label: "Animation",
  capability_status: "confirmed",
  territory_names: null,
  my_verdict: null,
  ...extra,
});

describe("Besoins › Pour moi", () => {
  it("ne garde que les compétences confirmées de la personne elle-même", () => {
    const rows = [
      match("a", "q1", "Animer un atelier"),
      match("b", "q2", "Comptabilité", { capability_status: "inferred" }),
      match("c", "q3", "Cartographie", { helper_type: "guild", helper_id: "g1" }),
      match("d", "q4", "Un lieu", { direction: "help_for_you", helper_id: "u2" }),
      match("e", "q5", "Traduction", { helper_id: "u2" }),
    ];
    const { quests } = selectNeedsForMe(rows, { userId: ME, seed: 1 });
    expect(quests.map((q) => q.questId)).toEqual(["q1"]);
  });

  it("compte à part les besoins qu'une compétence à confirmer rejoindrait, pour inviter à la confirmer", () => {
    const rows = [
      match("a", "q1", "Animer un atelier"),
      match("b", "q1", "Animer un atelier", { capability_status: "inferred", capability_label: "Facilitation" }),
      match("c", "q2", "Comptabilité", { capability_status: "inferred" }),
      match("d", "q3", "Budget", { capability_status: "inferred" }),
      match("e", "q3", "budget ", { capability_status: "inferred" }),
    ];
    expect(selectNeedsForMe(rows, { userId: ME, seed: 1 }).awaitingConfirmation).toBe(2);
  });

  it("écarte ce que la personne a écarté ou qui est déjà réalisé", () => {
    const rows = [
      match("a", "q1", "Animer", { my_verdict: "not_relevant" }),
      match("b", "q2", "Former", { done: true }),
      match("c", "q3", "Écrire", { my_verdict: "help" }),
    ];
    const { quests } = selectNeedsForMe(rows, { userId: ME, seed: 1 });
    expect(quests.map((q) => q.questId)).toEqual(["q3"]);
    expect(quests[0].needs[0].helpOffered).toBe(true);
  });

  it("une carte par quête, un besoin une fois (la meilleure correspondance du moteur), les besoins inscrits avant les supposés", () => {
    const rows = [
      match("a", "q1", "Un lieu de stockage", { need_kind: "implied", capability_label: "Logistique" }),
      match("b", "q1", "Animer un atelier", { capability_label: "Animation" }),
      match("c", "q1", "animer un atelier", { capability_label: "Facilitation" }),
    ];
    const { quests } = selectNeedsForMe(rows, { userId: ME, seed: 1 });
    expect(quests).toHaveLength(1);
    expect(quests[0].needs.map((n) => [n.label, n.kind, n.capabilityLabel])).toEqual([
      ["Animer un atelier", "explicit", "Animation"],
      ["Un lieu de stockage", "implied", "Logistique"],
    ]);
  });

  it("met d'abord les quêtes dont la personne fait partie, puis un tirage stable pour un même affichage", () => {
    const rows = ["q1", "q2", "q3", "q4", "q5", "q6"].map((q, i) => match(`m${i}`, q, `Besoin ${q}`));
    const team = new Set(["q5"]);
    const first = selectNeedsForMe(rows, { userId: ME, teamQuestIds: team, seed: 42 }).quests.map((q) => q.questId);
    expect(first[0]).toBe("q5");
    expect(selectNeedsForMe(rows, { userId: ME, teamQuestIds: team, seed: 42 }).quests.map((q) => q.questId)).toEqual(first);
    expect([...first].sort()).toEqual(["q1", "q2", "q3", "q4", "q5", "q6"]);
    const orders = new Set([1, 2, 3, 4, 5].map((seed) =>
      selectNeedsForMe(rows, { userId: ME, teamQuestIds: team, seed }).quests.map((q) => q.questId).join()));
    expect(orders.size).toBeGreaterThan(1);
    for (const o of orders) expect(o.startsWith("q5")).toBe(true);
  });
});

describe("portée de l'onglet Besoins", () => {
  const p = (s: string) => new URLSearchParams(s);

  it("« Pour moi » par défaut avec un compte, tous les besoins sans compte", () => {
    expect(needsScope(p("tab=needs"), false)).toBe("me");
    expect(needsScope(p("tab=needs"), true)).toBe("all");
    expect(needsScope(p("tab=needs&scope=me"), true)).toBe("all");
  });

  it("suit la portée de l'adresse", () => {
    expect(needsScope(p("scope=me_and_guilds"), false)).toBe("me_and_guilds");
    expect(needsScope(p("scope=all&offer=n1"), false)).toBe("all");
    expect(needsScope(p("scope=n_importe_quoi"), false)).toBe("me");
  });

  it("une vue filtrée partagée sans portée reste la liste filtrée de tous les besoins", () => {
    expect(needsScope(p("territory=t1"), false)).toBe("all");
    expect(needsScope(p("category=PLACE"), false)).toBe("all");
    expect(needsScope(p("q=jardin"), false)).toBe("all");
    expect(needsScope(p("territory=t1&scope=me"), false)).toBe("me");
  });

  it("choisir « Pour moi » retire les filtres de la liste, qu'il n'applique pas", () => {
    const next = paramsForScope(p("tab=needs&scope=all&territory=t1&category=PLACE&q=jardin"), "me");
    expect(next.toString()).toBe("tab=needs");
    expect(needsScope(next, false)).toBe("me");
  });

  it("choisir une autre portée garde les filtres", () => {
    expect(paramsForScope(p("tab=needs&territory=t1"), "all").toString()).toBe("tab=needs&territory=t1&scope=all");
  });
});
