import { describe, expect, it } from "vitest";
import type { AssistantProposal } from "@/lib/assistantProposals";
import { groupByGuild, initialQuest, isLieuNeedProposal, publishLieuNeed } from "@/lib/lieuNeedProposals";

const need = (over: Partial<AssistantProposal> & { guild_id?: string | null } = {}): AssistantProposal => ({
  id: "p1", quest_id: null, guild_id: "g1", kind: "besoin", payload: { title: "Un local" }, source: "Entretien Space2 du 2026-12-14",
  assistant: "troistiers.space", origin: "space2", status: "pending", applied_id: null, created_at: "2026-12-14T10:00:00Z", ...over,
});

describe("besoins remontés par les entretiens d'un lieu", () => {
  it("ne retient que les besoins en attente, sur un lieu, sans quête", () => {
    expect(isLieuNeedProposal(need())).toBe(true);
    expect(isLieuNeedProposal(need({ quest_id: "q1", guild_id: null }))).toBe(false);
    expect(isLieuNeedProposal(need({ kind: "projet" }))).toBe(false);
    expect(isLieuNeedProposal(need({ kind: "acteur" }))).toBe(false);
    expect(isLieuNeedProposal(need({ status: "applied" }))).toBe(false);
    expect(isLieuNeedProposal(need({ guild_id: null }))).toBe(false);
  });

  it("groupe par lieu en gardant l'ordre d'arrivée", () => {
    const rows = [need({ id: "a", guild_id: "g1" }), need({ id: "b", guild_id: "g2" }), need({ id: "c", guild_id: "g1" })];
    expect(groupByGuild(rows).map(([g, list]) => [g, list.map((r) => r.id)])).toEqual([["g1", ["a", "c"]], ["g2", ["b"]]]);
  });

  it("présélectionne la quête suggérée si la personne peut y écrire, sinon la seule possible", () => {
    const quests = [{ id: "q1" }, { id: "q2" }];
    expect(initialQuest({ payload: { suggested_quest_id: "q2" } }, quests)).toBe("q2");
    expect(initialQuest({ payload: { suggested_quest_id: "q9" } }, quests)).toBe("");
    expect(initialQuest({ payload: {} }, [{ id: "q1" }])).toBe("q1");
    expect(initialQuest({ payload: { suggested_quest_id: "q1" } }, [])).toBe("");
  });

  it("publie dans la quête choisie, puis marque la proposition publiée", async () => {
    const calls: { table: string; op: string; values?: any }[] = [];
    const client = {
      from: (table: string) => {
        let op = "select"; let values: any;
        const answer = () => { calls.push({ table, op, values }); return { data: op === "update" ? [{ id: "p1" }] : { id: "n1" }, error: null as any }; };
        const b: any = {
          insert: (v: any) => { op = "insert"; values = v; return b; },
          update: (v: any) => { op = "update"; values = v; return b; },
          select: () => b, eq: () => b,
          single: () => Promise.resolve(answer()),
          then: (ok: any, ko: any) => Promise.resolve(answer()).then(ok, ko),
        };
        return b;
      },
    };
    const id = await publishLieuNeed(client, "u1", need({ payload: { title: "Un local", category: "TOOLS" } }), "q2");
    expect(id).toBe("n1");
    expect(calls[0]).toMatchObject({ table: "quest_needs", op: "insert", values: { quest_id: "q2", title: "Un local", category: "TOOLS", created_by_user_id: "u1" } });
    expect(calls[1]).toMatchObject({ table: "assistant_proposals", op: "update", values: { status: "applied", applied_id: "n1" } });
  });

  it("refuse de publier sans quête", async () => {
    await expect(publishLieuNeed({}, "u1", need(), "")).rejects.toThrow("quest required");
  });
});
