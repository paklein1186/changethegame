import { describe, expect, it, vi } from "vitest";
import { applyProposal, appliedHref, autoKinds, proposalItemSchema, type AssistantProposal } from "@/lib/assistantProposals";

const proposal = (over: Partial<AssistantProposal>): AssistantProposal => ({
  id: "p1", quest_id: "q1", kind: "besoin", payload: { title: "Animateur nature" }, source: null, assistant: null,
  origin: "conversation", status: "pending", applied_id: null, created_at: "2026-12-12T10:00:00Z", ...over,
});

// Client simulé : note chaque écriture ; refuse les tables listées dans `refuse`.
function fakeClient(refuse: string[] = []) {
  const calls: { table: string; op: string; values?: any }[] = [];
  const from = (table: string) => {
    let op = "select"; let values: any;
    const answer = () => {
      calls.push({ table, op, values });
      if (refuse.includes(table)) return { data: null as any, error: { message: "refusé", code: "42501" } as any };
      return { data: op === "update" ? [{ id: "p1" }] : { id: `${table}-1` }, error: null };
    };
    const b: any = {
      insert: (v: any) => { op = "insert"; values = v; return b; },
      update: (v: any) => { op = "update"; values = v; return b; },
      select: () => b, eq: () => b,
      single: () => Promise.resolve(answer()),
      then: (ok: any, ko: any) => Promise.resolve(answer()).then(ok, ko),
    };
    return b;
  };
  const rpc = vi.fn(async (name: string, args: any) => {
    calls.push({ table: `rpc:${name}`, op: "rpc", values: args });
    return name === "offer_quest_resources" ? { data: { saved: 1, refused: [] }, error: null } : { data: null, error: null };
  });
  return { client: { from, rpc }, calls };
}

describe("propositions de l'assistant", () => {
  it("ne garde que les types connus dans les réglages", () => {
    expect(autoKinds({ auto_kinds: ["nouvelle", "guilde", "tache"] })).toEqual(["nouvelle", "tache"]);
    expect(autoKinds(null)).toEqual([]);
  });

  it("refuse une proposition sans titre ou d'un type inconnu", () => {
    expect(proposalItemSchema.safeParse({ kind: "nouvelle", title: "" }).success).toBe(false);
    expect(proposalItemSchema.safeParse({ kind: "guilde", title: "x" }).success).toBe(false);
    expect(proposalItemSchema.safeParse({ kind: "besoin", title: "Animateur", category: "SKILLS" }).success).toBe(true);
  });

  it("publie un besoin par l'écriture habituelle puis marque la proposition", async () => {
    const { client, calls } = fakeClient();
    await applyProposal(client, "u1", proposal({ payload: { title: "Animateur nature", category: "SKILLS" } }));
    expect(calls[0]).toMatchObject({ table: "quest_needs", op: "insert", values: { quest_id: "q1", title: "Animateur nature", category: "SKILLS", status: "OPEN", created_by_user_id: "u1" } });
    expect(calls[1]).toMatchObject({ table: "assistant_proposals", op: "update", values: { status: "applied", applied_id: "quest_needs-1" } });
  });

  it("prévient les abonnés d'une nouvelle publiée, et marque une publication automatique", async () => {
    const { client, calls } = fakeClient();
    await applyProposal(client, "u1", proposal({ kind: "nouvelle", payload: { title: "Subvention obtenue", description: "La région finance…" } }), true);
    expect(calls.map((c) => c.table)).toEqual(["quest_updates", "rpc:notify_quest_update", "assistant_proposals"]);
    expect(calls[2].values.status).toBe("auto_applied");
  });

  it("propose la ressource comme apport de la personne quand elle n'est pas responsable", async () => {
    const { client, calls } = fakeClient(["quest_resources"]);
    await applyProposal(client, "u1", proposal({ kind: "ressource", payload: { title: "Une remorque", resource_kind: "materiel" } }));
    expect(calls.map((c) => c.table)).toEqual(["quest_resources", "rpc:offer_quest_resources", "assistant_proposals"]);
  });

  it("ne marque rien publié quand la base refuse", async () => {
    const { client, calls } = fakeClient(["quest_subtasks"]);
    await expect(applyProposal(client, "u1", proposal({ kind: "tache", payload: { title: "Réserver la salle" } }))).rejects.toBeTruthy();
    expect(calls.some((c) => c.table === "assistant_proposals")).toBe(false);
  });

  it("mène à l'endroit où l'on voit ce qui a été publié", () => {
    expect(appliedHref({ kind: "tache", quest_id: "q1" })).toBe("/quests/q1?tab=work&section=tasks");
    expect(appliedHref({ kind: "besoin", quest_id: "q1" })).toBe("/quests/q1?tab=activity&section=opportunities");
  });
});
