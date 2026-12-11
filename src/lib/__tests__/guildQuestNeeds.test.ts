import { describe, expect, it } from "vitest";
import { groupGuildNeeds, type NeedMatch, type QuestNeedRow } from "@/lib/guildQuestNeeds";

const quests = [{ id: "q1", title: "Jardin partagé" }, { id: "q2", title: "Atelier vélo" }];
const need = (id: string, quest_id: string, title: string, status = "OPEN"): QuestNeedRow =>
  ({ id, quest_id, title, description: null, category: "SKILLS", status });
const match = (quest_id: string, need_label: string, helper_id: string, extra: Partial<NeedMatch> = {}): NeedMatch => ({
  quest_id, need_label, need_kind: "explicit", need_category: "SKILLS", helper_type: "profile", helper_id,
  helper_name: helper_id, helper_avatar: null, capability_label: "Maraîchage", capability_status: "suggested", score: 0.5, ...extra,
});

describe("guild quest needs", () => {
  it("lists the open needs of the guild's quests with who could help", () => {
    const out = groupGuildNeeds(
      [need("n1", "q1", "Maraîcher"), need("n2", "q2", "Mécanicien"), need("n3", "q1", "Fini", "DONE"), need("n4", "other", "Ailleurs")],
      [match("q1", "maraîcher ", "ana", { score: 0.4 }), match("q1", "Maraîcher", "bo", { capability_status: "confirmed", score: 0.3 })],
      quests,
    );
    expect(out.map((n) => n.title)).toEqual(["Maraîcher", "Mécanicien"]);
    expect(out[0].helpers.map((h) => h.helper_id)).toEqual(["bo", "ana"]);
    expect(out[1].helpers).toEqual([]);
  });

  it("adds the needs the engine assumes, after the written ones", () => {
    const out = groupGuildNeeds([need("n1", "q2", "Mécanicien")], [match("q1", "Assurance", "co", { need_kind: "implied", need_category: "LEGAL" })], quests);
    expect(out.map((n) => [n.title, n.kind, n.needId])).toEqual([["Mécanicien", "explicit", "n1"], ["Assurance", "implied", null]]);
    expect(out[1].category).toBe("LEGAL");
  });

  it("keeps three helpers at most, one card each, without dismissed ones", () => {
    const ms = ["a", "b", "b", "c", "d"].map((h, i) => match("q1", "Maraîcher", h, { score: 1 - i / 10 }));
    ms.push(match("q1", "Maraîcher", "z", { score: 2, my_verdict: "not_relevant" }));
    const out = groupGuildNeeds([need("n1", "q1", "Maraîcher")], ms, quests);
    expect(out[0].helpers.map((h) => h.helper_id)).toEqual(["a", "b", "c"]);
  });
});
