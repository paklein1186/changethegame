import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { pickHelpOnMyQuests } from "@/lib/questOpportunityPreview";

const row = (o: Record<string, unknown>) => ({
  match_id: "m", quest_id: "q1", quest_title: "Jardin", direction: "help_for_you", need_label: "Compta",
  helper_id: "h1", score: 0.5, my_verdict: null as string | null, ...o,
});

describe("« Sur vos quêtes : qui pourrait aider »", () => {
  it("ne garde que les quêtes en cours de la personne, celles qui ont le plus de pistes d'abord", () => {
    const rows = [
      row({ match_id: "a", quest_id: "q1", helper_id: "h1" }),
      row({ match_id: "b", quest_id: "q2", quest_title: "Atelier", helper_id: "h1" }),
      row({ match_id: "c", quest_id: "q2", quest_title: "Atelier", helper_id: "h2", need_label: "Bois" }),
      row({ match_id: "d", quest_id: "q3", quest_title: "Tenue pour Pi", helper_id: "h3" }),
    ];
    const { quests, withLeads } = pickHelpOnMyQuests(rows, [{ quest_id: "q1", title: "Jardin" }, { quest_id: "q2", title: null }]);
    expect(quests.map((q) => q.questId)).toEqual(["q2", "q1"]);
    expect(quests[0]).toMatchObject({ title: "Atelier", total: 2 });
    expect(withLeads).toBe(2);
  });

  it("écarte les pistes où c'est la personne qui aiderait, celles qu'elle a écartées, et les quêtes sans piste", () => {
    const rows = [
      row({ match_id: "a", direction: "you_can_help" }),
      row({ match_id: "b", my_verdict: "not_relevant" }),
    ];
    expect(pickHelpOnMyQuests(rows, [{ quest_id: "q1", title: "Jardin" }]).quests).toEqual([]);
  });

  it("limite le nombre de quêtes et de pistes par quête", () => {
    const rows = Array.from({ length: 6 }, (_, i) => row({ match_id: `m${i}`, helper_id: `h${i}`, need_label: `B${i}` }));
    const many = Array.from({ length: 6 }, (_, i) => ({ quest_id: i === 0 ? "q1" : `x${i}`, title: `Q${i}` }));
    const { quests } = pickHelpOnMyQuests(rows, many, { quests: 4, perQuest: 3 });
    expect(quests).toHaveLength(1);
    expect(quests[0].shown).toHaveLength(3);
    expect(quests[0].total).toBe(6);
  });

  it("partage les requêtes et les caches de « Pour moi » et de l'accueil, sans requête nouvelle", () => {
    const ui = readFileSync("src/components/explore/HelpOnMyQuests.tsx", "utf8");
    expect(ui).toContain('opportunitiesQueryKey(userId, null, "me")');
    expect(ui).toContain('queryKey: ["my-active-quests", userId]');
    expect(readFileSync("src/components/explore/NeedsExplore.tsx", "utf8")).toContain("<HelpOnMyQuests userId={currentUser.id} />");
  });
});
