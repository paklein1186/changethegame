/**
 * Propositions de l'assistant (décisions de PA, 2026-12-12) : besoins, ressources, nouvelles et tâches qu'un
 * assistant (conversation ou agent de veille) propose pour une quête. Publier passe par les écritures habituelles,
 * avec les droits de la personne : ce module sert à l'écran (Mon espace › Mon assistant) et au MCP (mode
 * automatique choisi par la personne, type par type). Pas d'import du client du navigateur : le client est passé.
 */
import { z } from "zod";

export const PROPOSAL_KINDS = ["besoin", "ressource", "nouvelle", "tache"] as const;
export type ProposalKind = (typeof PROPOSAL_KINDS)[number];
export const RESOURCE_KIND_VALUES = ["lieu", "materiel", "savoir_faire", "competence", "donnees", "financement", "reseau", "temps", "autre"] as const;
export const NEED_CATEGORY_LIST = ["GENERAL", "SKILLS", "FUNDING", "TOOLS", "MENTORSHIP", "VISIBILITY", "PARTNERSHIPS", "VOLUNTEER"] as const;

/** Une proposition telle que l'assistant l'envoie (outil MCP propose_quest_items). */
export const proposalItemSchema = z.object({
  kind: z.enum(["besoin", "ressource", "nouvelle", "tache"]).describe("besoin: something the project lacks; ressource: something the project has and can share; nouvelle: a news item for the quest's followers (an event, a result, funding obtained, a new partner); tache: a concrete task for the team."),
  title: z.string().trim().min(1).max(200).describe("Short and concrete. For a nouvelle, its headline."),
  description: z.string().trim().max(5000).optional().describe("Details, in the quest's language. For a nouvelle, the text people will read. Never filler."),
  category: z.enum(["GENERAL", "SKILLS", "FUNDING", "TOOLS", "MENTORSHIP", "VISIBILITY", "PARTNERSHIPS", "VOLUNTEER"]).optional().describe("For a besoin only."),
  resource_kind: z.enum(["lieu", "materiel", "savoir_faire", "competence", "donnees", "financement", "reseau", "temps", "autre"]).optional().describe("For a ressource only."),
  source: z.string().trim().max(500).optional().describe("Where it was found: page address, document name and page, or 'conversation'."),
});
export type ProposalItem = z.infer<typeof proposalItemSchema>;

export interface AssistantProposal {
  id: string;
  quest_id: string;
  kind: ProposalKind;
  payload: { title: string; description?: string; category?: string; resource_kind?: string };
  source: string | null;
  assistant: string | null;
  origin: "conversation" | "veille";
  status: "pending" | "applied" | "auto_applied" | "dismissed";
  applied_id: string | null;
  created_at: string;
}

export function isProposalKind(v: unknown): v is ProposalKind {
  return typeof v === "string" && (PROPOSAL_KINDS as readonly string[]).includes(v);
}

/** Les types que la personne laisse publier sans elle ; les réglages inconnus sont ignorés. */
// Le MCP empaquette ce module avec esbuild, qui efface les annotations de type : les valeurs par défaut ci-dessous
// gardent les paramètres typés dans la fonction générée (JSON.parse rend un any, comme le client Supabase).
const ANY = (): any => JSON.parse("null");

export function autoKinds(settings: { auto_kinds?: unknown } | null | undefined = ANY()): ProposalKind[] {
  const raw: unknown[] = Array.isArray(settings?.auto_kinds) ? settings!.auto_kinds as unknown[] : [];
  return PROPOSAL_KINDS.filter((k) => raw.includes(k));
}

/** Où voir ce qui a été publié. */
export function appliedHref(p: Pick<AssistantProposal, "kind" | "quest_id">): string {
  const base = `/quests/${p.quest_id}`;
  if (p.kind === "tache") return `${base}?tab=work&section=tasks`;
  if (p.kind === "nouvelle") return `${base}?tab=activity&section=updates`;
  return `${base}?tab=activity&section=opportunities`;
}

/**
 * Publie une proposition avec les droits de la personne (client authentifié), puis la marque publiée.
 * Rend l'id de ce qui a été écrit. Lève si la base refuse : rien n'est marqué publié dans ce cas.
 */
export async function applyProposal(client: any = ANY(), userId: string = "", p: AssistantProposal = ANY(), auto = false): Promise<string> {
  const { title, description, category, resource_kind } = p.payload;
  let appliedId: string;
  if (p.kind === "besoin") {
    const { data, error } = await client.from("quest_needs").insert({
      quest_id: p.quest_id, title, description: description ?? null, category: category ?? "GENERAL", status: "OPEN", created_by_user_id: userId,
    }).select("id").single();
    if (error) throw error;
    appliedId = data.id;
  } else if (p.kind === "tache") {
    const { data, error } = await client.from("quest_subtasks").insert({
      quest_id: p.quest_id, title, description: description ?? null, status: "TODO", order_index: 0,
    }).select("id").single();
    if (error) throw error;
    appliedId = data.id;
  } else if (p.kind === "nouvelle") {
    const { data, error } = await client.from("quest_updates").insert({
      quest_id: p.quest_id, author_id: userId, title, content: description ?? null, type: "GENERAL", is_draft: false,
    }).select("id").single();
    if (error) throw error;
    appliedId = data.id;
    // Les abonnés et membres qui voient la quête sont prévenus : c'est ainsi que l'information circule.
    try { await client.rpc("notify_quest_update", { p_update_id: appliedId }); } catch { /* une notification manquée ne casse pas la publication */ }
  } else {
    // Ressource du projet pour ses responsables ; sinon, ce que la personne apporte.
    const row = { quest_id: p.quest_id, kind: resource_kind ?? "autre", title, description: description ?? null, source: "projet" };
    const { data, error } = await client.from("quest_resources").insert(row).select("id").single();
    if (!error) appliedId = data.id;
    else {
      const offered = await client.rpc("offer_quest_resources", {
        p_quest_id: p.quest_id, p_items: [{ kind: resource_kind ?? "autre", title, description }],
      });
      if (offered.error) throw offered.error;
      if (!offered.data?.saved) throw new Error(offered.data?.refused?.[0]?.reason ?? "not saved");
      appliedId = p.id;
    }
  }
  const { data: marked, error: markError } = await client.from("assistant_proposals")
    .update({ status: auto ? "auto_applied" : "applied", applied_id: appliedId, decided_at: new Date().toISOString() })
    .eq("id", p.id).select("id");
  if (markError || !marked?.length) throw markError ?? new Error("proposal not marked");
  return appliedId;
}

export async function dismissProposal(client: any = ANY(), id: string = "") {
  const { data, error } = await client.from("assistant_proposals")
    .update({ status: "dismissed", decided_at: new Date().toISOString() }).eq("id", id).select("id");
  if (error || !data?.length) throw error ?? new Error("not dismissed");
}
