import { describe, expect, it } from "vitest";
import { assumedGuildChips, filterAssumedGroups, NO_GUILD, type AssumedNeed, type AssumedQuestMeta } from "@/lib/assumedNeeds";

const need = (quest_id: string, over: Partial<AssumedNeed> = {}): AssumedNeed =>
  ({ id: Math.random().toString(), quest_id, label: "Besoin", category: "SKILLS", kind: "assumed", reason: null, priority: 2, created_at: "2026-12-01", ...over });
const meta = (over: Partial<AssumedQuestMeta> = {}): AssumedQuestMeta =>
  ({ title: "Quête", image: null, guildId: null, guildName: null, guildLogo: null, updatedAt: null, ...over });

const groups = [
  { questId: "a", items: [need("a", { created_at: "2026-12-20" })] },
  { questId: "b", items: [need("b", { priority: 1 }), need("b", { priority: 1 })] },
  { questId: "c", items: [need("c", { created_at: "2026-12-10" })] },
];
const metas = {
  a: meta({ guildId: "g1", guildName: "Une", updatedAt: "2026-11-01" }),
  b: meta({ guildId: "g1", guildName: "Une", updatedAt: "2026-12-25" }),
  c: meta({}),
};

describe("besoins supposés : affichage digeste", () => {
  it("propose une pastille par guilde, la plus fournie d'abord, « sans guilde » à la fin", () => {
    expect(assumedGuildChips(groups, metas).map((c) => [c.id, c.quests])).toEqual([["g1", 2], [NO_GUILD, 1]]);
  });

  it("n'affiche que la guilde choisie", () => {
    expect(filterAssumedGroups(groups, metas, { guild: "g1", sort: "recent" }).map((g) => g.questId)).toEqual(["a", "b"]);
    expect(filterAssumedGroups(groups, metas, { guild: NO_GUILD, sort: "recent" }).map((g) => g.questId)).toEqual(["c"]);
  });

  it("trie par besoin le plus récent, par quête active ou par urgence", () => {
    expect(filterAssumedGroups(groups, metas, { guild: null, sort: "recent" }).map((g) => g.questId)).toEqual(["a", "c", "b"]);
    expect(filterAssumedGroups(groups, metas, { guild: null, sort: "active" })[0].questId).toBe("b");
    expect(filterAssumedGroups(groups, metas, { guild: null, sort: "urgent" })[0].questId).toBe("b");
  });

  it("écarte les quêtes que la personne ne voit plus", () => {
    expect(filterAssumedGroups(groups, { a: metas.a }, { guild: null, sort: "recent" }).map((g) => g.questId)).toEqual(["a"]);
  });
});

describe("« Déjà réalisé »", () => {
  it("ajoute le besoin puis le marque pourvu, et refuse une mise à jour sans effet", async () => {
    const { markNeedAlreadyMet } = await import("@/lib/assumedNeeds");
    const calls: string[] = [];
    const client = (updated: unknown[]) => ({
      rpc: async (name: string) => { calls.push(name); return { data: "need-1", error: null as unknown }; },
      from: () => ({ update: (v: any) => ({ eq: () => ({ select: async () => { calls.push(`update:${v.status}`); return { data: updated, error: null as unknown }; } }) }) }),
    });
    await expect(markNeedAlreadyMet(client([{ id: "need-1" }]), "s1")).resolves.toBe("need-1");
    expect(calls).toEqual(["accept_need_suggestion", "update:MET"]);
    await expect(markNeedAlreadyMet(client([]), "s1")).rejects.toBeTruthy();
  });
});
