import { describe, expect, it } from "vitest";
import { actorAction, actorsToAdd, addActorToNetwork, actorSummary } from "@/lib/assistantActors";
import { appliedHref, invitationText, type AssistantProposal } from "@/lib/assistantProposals";

const proposal = (p: Partial<AssistantProposal>): AssistantProposal => ({
  id: "p1", quest_id: null, guild_id: "g1", kind: "acteur", payload: { title: "RaYonne — École ETRE Yonne", role: "member" },
  source: null, assistant: null, origin: "veille", status: "pending", applied_id: null, created_at: "2026-12-14", ...p,
});

describe("actorsToAdd", () => {
  it("garde les acteurs sans fiche : proposés, « à inviter » et déjà invités à l'ancienne", () => {
    const rows = [
      proposal({ id: "a" }),
      proposal({ id: "b", status: "a_inviter" }),
      proposal({ id: "c", status: "applied" }), // invité à la main : publié sans fiche
      proposal({ id: "d", status: "applied", applied_id: "x", payload: { title: "Relié", entity_type: "GUILD", entity_id: "x" } }),
      proposal({ id: "e", payload: { title: "Déjà là", entity_type: "COMPANY", entity_id: "c1" } }),
      proposal({ id: "f", status: "dismissed" }),
      proposal({ id: "g", kind: "besoin" }),
    ];
    const { toAdd, invited } = actorsToAdd(rows);
    expect(toAdd.map((p) => p.id)).toEqual(["a", "b"]);
    expect(invited.map((p) => p.id)).toEqual(["c"]);
  });
});

describe("actorAction", () => {
  it("relie la fiche trouvée (RaYonne est déjà une guilde), sinon crée la fiche", () => {
    expect(actorAction({ proposal_id: "p1", entity_type: "GUILD", entity_id: "780f", name: "RaYonne — École ETRE Yonne", can_add: true }))
      .toEqual({ kind: "link", entityType: "GUILD", entityId: "780f", name: "RaYonne — École ETRE Yonne" });
    expect(actorAction({ proposal_id: "p1", entity_type: null, entity_id: null, name: null, can_add: true })).toEqual({ kind: "create" });
    expect(actorAction(undefined)).toEqual({ kind: "create" });
  });

  it("passe la fiche choisie à la base, ou rien pour qu'elle la retrouve ou la crée", async () => {
    const calls: { name: string; args: Record<string, unknown> }[] = [];
    const client = { rpc: async (name: string, args: Record<string, unknown>) => {
      calls.push({ name, args });
      return { data: { entity_type: "COMPANY", entity_id: "c1", name: "SCANI", created: true, link_status: "validated" }, error: null as Error | null };
    } };
    await addActorToNetwork(client, "p1", { kind: "link", entityType: "GUILD", entityId: "780f", name: "RaYonne" });
    const added = await addActorToNetwork(client, "p2", { kind: "create" });
    expect(calls).toEqual([
      { name: "add_assistant_actor", args: { p_proposal_id: "p1", p_entity_type: "GUILD", p_entity_id: "780f" } },
      { name: "add_assistant_actor", args: { p_proposal_id: "p2", p_entity_type: null, p_entity_id: null } },
    ]);
    expect(added.created).toBe(true);
    await expect(addActorToNetwork({ rpc: async () => ({ data: null as unknown, error: new Error("refus") }) }, "p3", { kind: "create" })).rejects.toThrow("refus");
  });
});

describe("invitation et adresse d'un acteur ajouté", () => {
  it("invite à revendiquer la page quand elle existe", () => {
    const text = invitationText("SCANI", "Convergence des Possibles", "https://changethegame.xyz", "https://changethegame.xyz/companies/c1");
    expect(text).toContain("https://changethegame.xyz/companies/c1");
    expect(text).toContain("Demandez à la gérer");
    expect(text).not.toContain("/initiative");
  });

  it("mène à la fiche reliée", () => {
    expect(appliedHref({ kind: "acteur", quest_id: null, guild_id: "g1", payload: { title: "X", entity_type: "COMPANY", entity_id: "c1" } })).toBe("/companies/c1");
    expect(appliedHref({ kind: "acteur", quest_id: null, guild_id: "g1", payload: { title: "X", entity_type: "GUILD", entity_id: "g2" } })).toBe("/guilds/g2");
    expect(appliedHref({ kind: "acteur", quest_id: "q1", payload: { title: "X" } })).toBe("/quests/q1");
  });
});

describe("actorSummary", () => {
  it("garde la première phrase de la description", () => {
    expect(actorSummary("Collectif d'artistes qui anime des marches sonores à Bruxelles. Fondé en 2019, il travaille avec…"))
      .toBe("Collectif d'artistes qui anime des marches sonores à Bruxelles.");
  });
  it("coupe une phrase trop longue sur un mot", () => {
    const s = actorSummary("mot ".repeat(100), 40)!;
    expect(s.length).toBeLessThanOrEqual(40);
    expect(s.endsWith("mot…")).toBe(true);
  });
  it("n'invente rien sans description", () => {
    expect(actorSummary(undefined)).toBeNull();
    expect(actorSummary("   ")).toBeNull();
  });
  it("ne coupe pas sur un point dans un sigle ou un nombre", () => {
    expect(actorSummary("Coopérative de 2.5 salariés en énergie solaire")).toBe("Coopérative de 2.5 salariés en énergie solaire");
  });
});
