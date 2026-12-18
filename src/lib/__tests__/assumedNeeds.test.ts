import { describe, expect, it } from "vitest";
import { acceptNeedSuggestions, groupAssumedNeeds, proposeMoreNeeds, stopNeedSuggestions } from "@/lib/assumedNeeds";

const n = (id: string, quest_id: string, priority = 2) => ({ id, quest_id, label: id, category: "GENERAL", kind: "implied", reason: null as string | null, priority });

describe("groupAssumedNeeds", () => {
  it("groups by quest, fullest quest first, urgent needs first", () => {
    const g = groupAssumedNeeds([n("a", "q1"), n("b", "q2", 3), n("c", "q2", 1), n("d", "q3")]);
    expect(g.map((x) => x.questId)).toEqual(["q2", "q1", "q3"]);
    expect(g[0].items.map((x) => x.id)).toEqual(["c", "b"]);
  });
});

describe("acceptNeedSuggestions", () => {
  it("accepte chaque besoin et compte les refus sans s'arrêter", async () => {
    const seen: string[] = [];
    const res = await acceptNeedSuggestions(async (id) => {
      seen.push(id);
      if (id === "b") return { error: new Error("Not allowed") };
      if (id === "c") throw new Error("réseau");
      return { error: null };
    }, ["a", "b", "c", "d"]);
    expect(seen).toEqual(["a", "b", "c", "d"]);
    expect(res).toEqual({ added: 2, failed: 2 });
  });
});

/** Faux client : note chaque écriture (table, opération, filtres) et répond sans erreur. */
function fakeClient(opts: { insertError?: { code: string } } = {}) {
  const calls: string[] = [];
  const chain = (label: string, result: unknown = { error: null }) => {
    const c: any = {
      eq: (k: string, v: string) => { label += ` ${k}=${v}`; return c; },
      then: (ok: (v: unknown) => void) => { calls.push(label); ok(result); },
    };
    return c;
  };
  const client = {
    from: (table: string) => ({
      update: (v: { status: string }) => chain(`${table}.update(${v.status})`),
      delete: () => chain(`${table}.delete`),
      insert: () => { calls.push(`${table}.insert`); return Promise.resolve({ error: opts.insertError ?? null }); },
    }),
    functions: { invoke: (name: string, o: { body: { mode: string; quest_id: string } }) => {
      calls.push(`invoke ${name} ${o.body.mode} ${o.body.quest_id}`);
      return Promise.resolve({ data: { needs_suggested: 3 }, error: null });
    } },
  };
  return { client, calls };
}

describe("proposeMoreNeeds", () => {
  it("lève l'arrêt puis relance l'analyse de la quête", async () => {
    const { client, calls } = fakeClient();
    expect(await proposeMoreNeeds(client, "q1")).toBe(3);
    expect(calls).toEqual(["need_suggestion_optouts.delete quest_id=q1", "invoke opportunity-engine quest q1"]);
  });

  it("écarte d'abord ce qui attend encore quand on renouvelle", async () => {
    const { client, calls } = fakeClient();
    await proposeMoreNeeds(client, "q1", { dismissRest: true });
    expect(calls[0]).toBe("need_suggestions.update(dismissed) quest_id=q1 status=suggested");
  });
});

describe("stopNeedSuggestions", () => {
  it("arrête la quête et écarte ce qui attendait, même déjà arrêtée", async () => {
    const { client, calls } = fakeClient({ insertError: { code: "23505" } });
    await stopNeedSuggestions(client, "q1", "u1");
    expect(calls).toEqual(["need_suggestion_optouts.insert", "need_suggestions.update(dismissed) quest_id=q1 status=suggested"]);
  });
});
