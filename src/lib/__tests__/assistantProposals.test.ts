import { describe, expect, it, vi } from "vitest";
import { applyProposal, appliedHref, autoKinds, invitationText, mayAutoApply, proposalItemSchema, type AssistantProposal } from "@/lib/assistantProposals";

const proposal = (over: Partial<AssistantProposal>): AssistantProposal => ({
  id: "p1", quest_id: "q1", kind: "besoin", payload: { title: "Animateur nature" }, source: null, assistant: null,
  origin: "conversation", status: "pending", applied_id: null, created_at: "2026-12-12T10:00:00Z", ...over,
});

// Client simulé : note chaque écriture ; refuse les tables listées dans `refuse`. `rows` donne ce que rend une
// lecture d'une table, `rpcData` ce que rend une fonction.
function fakeClient(refuse: string[] = [], rows: Record<string, any> = {}, rpcData: Record<string, any> = {}) {
  const calls: { table: string; op: string; values?: any }[] = [];
  const from = (table: string) => {
    let op = "select"; let values: any;
    const answer = () => {
      calls.push({ table, op, values });
      if (refuse.includes(table)) return { data: null as any, error: { message: "refusé", code: "42501" } as any };
      if (op === "select" && table in rows) return { data: rows[table], error: null };
      return { data: op === "update" ? [{ id: "p1" }] : { id: `${table}-1` }, error: null };
    };
    const b: any = {
      insert: (v: any) => { op = "insert"; values = v; return b; },
      update: (v: any) => { op = "update"; values = v; return b; },
      select: () => b, eq: () => b,
      single: () => Promise.resolve(answer()),
      maybeSingle: () => Promise.resolve(answer()),
      then: (ok: any, ko: any) => Promise.resolve(answer()).then(ok, ko),
    };
    return b;
  };
  const rpc = vi.fn(async (name: string, args: any) => {
    calls.push({ table: `rpc:${name}`, op: "rpc", values: args });
    if (name in rpcData) return { data: rpcData[name], error: null };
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

  it("ne publie seul que les types cochés, et une source interne seulement si la personne l'a permis", () => {
    const settings = { auto_kinds: ["nouvelle", "projet"], auto_internal: false };
    expect(mayAutoApply({ kind: "nouvelle", source_visibility: "public" }, settings)).toBe(true);
    expect(mayAutoApply({ kind: "nouvelle", source_visibility: "interne" }, settings)).toBe(false);
    expect(mayAutoApply({ kind: "nouvelle", source_visibility: "interne" }, { ...settings, auto_internal: true })).toBe(true);
    expect(mayAutoApply({ kind: "projet" }, settings)).toBe(false);
    expect(mayAutoApply({ kind: "besoin" }, settings)).toBe(false);
  });

  it("crée un projet en brouillon dans la guilde quand la personne l'administre", async () => {
    const { client, calls } = fakeClient();
    await applyProposal(client, "u1", proposal({ quest_id: null, guild_id: "g1", kind: "projet", payload: { title: "Jardin partagé", route: "create", nature: "idee" } }));
    expect(calls[0]).toMatchObject({ table: "quests", op: "insert", values: { title: "Jardin partagé", guild_id: "g1", is_draft: true, quest_nature: "IDEA", created_by_user_id: "u1" } });
    expect(calls.map((c) => c.table)).toEqual(["quests", "quest_hosts", "quest_affiliations", "assistant_proposals"]);
  });

  it("propose le projet à la coordination sinon, et jamais en automatique", async () => {
    const { client, calls } = fakeClient();
    await applyProposal(client, "u1", proposal({ quest_id: null, guild_id: "g1", kind: "projet", payload: { title: "Jardin partagé", route: "propose" } }));
    expect(calls[0]).toMatchObject({ table: "rpc:propose_guild_quest", values: { p_guild_id: "g1", p_title: "Jardin partagé" } });
    await expect(applyProposal(client, "u1", proposal({ guild_id: "g1", quest_id: null, kind: "projet", payload: { title: "X", route: "create" } }), true)).rejects.toBeTruthy();
  });

  it("garde la proposition en attente de la coordination quand la personne n'administre pas la guilde", async () => {
    const { client, calls } = fakeClient([], { guild_quest_proposals: { status: "pending", quest_id: null } }, { propose_guild_quest: "gqp1" });
    const id = await applyProposal(client, "u1", proposal({ quest_id: null, guild_id: "g1", kind: "projet", payload: { title: "Jardin partagé", route: "propose" } }));
    expect(id).toBe("gqp1");
    const mark = calls.find((c) => c.table === "assistant_proposals")!;
    expect(mark.values).toMatchObject({ status: "applied", applied_id: "gqp1" });
    expect(mark.values.payload).toBeUndefined();
  });

  it("retient la quête créée tout de suite quand la personne administre la guilde (PA, 2026-12-15)", async () => {
    const { client, calls } = fakeClient([], { guild_quest_proposals: { status: "accepted", quest_id: "q9" } }, { propose_guild_quest: "gqp1" });
    const p = proposal({ quest_id: null, guild_id: "g1", kind: "projet", payload: { title: "Jardin partagé", route: "propose" } });
    const id = await applyProposal(client, "u1", p);
    expect(id).toBe("q9");
    expect(calls.map((c) => c.table)).toEqual(["rpc:propose_guild_quest", "guild_quest_proposals", "assistant_proposals"]);
    const mark = calls[2];
    expect(mark.values).toMatchObject({ status: "applied", applied_id: "q9", payload: { title: "Jardin partagé", route: "propose", activated: true } });
    expect(appliedHref({ ...p, applied_id: "q9", payload: mark.values.payload })).toBe("/quests/q9");
    expect(appliedHref({ ...p, applied_id: "gqp1" })).toBe("/guilds/g1");
  });

  it("relie un acteur déjà présent, en attente de son accord", async () => {
    const { client, calls } = fakeClient();
    await applyProposal(client, "u1", proposal({ kind: "acteur", payload: { title: "Fondation Exemple", role: "funder", entity_type: "COMPANY", entity_id: "c1" } }));
    expect(calls[0]).toMatchObject({ table: "rpc:request_quest_link", values: { p_quest_id: "q1", p_entity_type: "COMPANY", p_entity_id: "c1", p_link_type: "funder" } });
    expect(calls[1]).toMatchObject({ table: "assistant_proposals", values: { status: "applied" } });
  });

  it("range un acteur sans fiche parmi ceux à ajouter au réseau, sans rien créer", async () => {
    const { client, calls } = fakeClient();
    await applyProposal(client, "u1", proposal({ kind: "acteur", payload: { title: "Collectif Exemple", role: "partner" } }));
    expect(calls).toEqual([{ table: "assistant_proposals", op: "update", values: { status: "a_inviter" } }]);
    expect(invitationText("Collectif Exemple", "Jardin partagé")).toContain("« Jardin partagé »");
  });
});
