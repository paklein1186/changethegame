/**
 * Propositions de l'assistant (décisions de PA, 2026-12-12) : besoins, ressources, nouvelles et tâches qu'un
 * assistant (conversation ou agent de veille) propose pour une quête. Publier passe par les écritures habituelles,
 * avec les droits de la personne : ce module sert à l'écran (Mon espace › Mon assistant) et au MCP (mode
 * automatique choisi par la personne, type par type). Pas d'import du client du navigateur : le client est passé.
 */
import { z } from "zod";
import { createProposedMethodology, type MethodologyProposalPayload } from "./methodologyProposals";
import { METHODOLOGY_DEFINITION } from "./methodologyDefinition";
import { readGuildQuestProposal } from "./guildQuestProposalOutcome";

// « methodologie » : déposée par propose_methodology, sans quête ni guilde (src/lib/methodologyProposals.ts).
export const PROPOSAL_KINDS = ["besoin", "ressource", "nouvelle", "tache", "projet", "acteur", "methodologie"] as const;
export type ProposalKind = (typeof PROPOSAL_KINDS)[number];
/** Ce que la personne peut laisser publier sans elle. Projets, acteurs et méthodologies se valident toujours à la main. */
export const AUTO_KINDS = ["besoin", "ressource", "nouvelle", "tache"] as const;
export const QUEST_ACTOR_ROLES = ["partner", "funder", "sponsor", "place_concerned"] as const;
export const GUILD_ACTOR_ROLES = ["member", "network_place"] as const;
export const RESOURCE_KIND_VALUES = ["lieu", "materiel", "savoir_faire", "competence", "donnees", "financement", "reseau", "temps", "autre"] as const;
export const NEED_CATEGORY_LIST = ["GENERAL", "SKILLS", "FUNDING", "TOOLS", "MENTORSHIP", "VISIBILITY", "PARTNERSHIPS", "VOLUNTEER"] as const;

/** Une proposition telle que l'assistant l'envoie (outil MCP propose_quest_items). */
export const proposalItemSchema = z.object({
  kind: z.enum(["besoin", "ressource", "nouvelle", "tache", "projet", "acteur"]).describe("On a quest — besoin: something the project lacks; ressource: something it has and can share; nouvelle: news for its followers (an event, a result, funding obtained, a new partner); tache: a concrete task for the team; acteur: an organisation or collective involved (partner, funder, sponsor, place). On a guild — projet: a new project of the network, proposed as a quest; acteur: an organisation or place joining its network."),
  title: z.string().trim().min(1).max(200).describe("Short and concrete. For a nouvelle, its headline."),
  description: z.string().trim().max(5000).optional().describe("Details, in the quest's language. For a nouvelle, the text people will read. For an acteur, start with one sentence saying what the structure is and does (it is shown on its card and becomes its page's description), from the source only. Never filler."),
  category: z.enum(["GENERAL", "SKILLS", "FUNDING", "TOOLS", "MENTORSHIP", "VISIBILITY", "PARTNERSHIPS", "VOLUNTEER"]).optional().describe("For a besoin only."),
  resource_kind: z.enum(["lieu", "materiel", "savoir_faire", "competence", "donnees", "financement", "reseau", "temps", "autre"]).optional().describe("For a ressource only."),
  source: z.string().trim().max(500).optional().describe("Where it was found: page address, document name and page, e-mail subject and date, or 'conversation'."),
  source_visibility: z.enum(["public", "interne"]).optional().describe("public when the source is a public web page; interne for an e-mail, a shared drive, a chat, a private document. Internal items are never published without the user unless they allowed it."),
  nature: z.enum(["idee", "projet", "mission"]).optional().describe(`For a projet: an idea, a project, or a mission (a precise, bounded task). A methodology is never a projet: ${METHODOLOGY_DEFINITION} Look for it with search_methodologies instead; if it does not exist, propose it with propose_methodology.`),
  role: z.enum(["partner", "funder", "sponsor", "place_concerned", "member", "network_place"]).optional().describe("For an acteur: on a quest partner, funder, sponsor or place_concerned; on a guild member (of its network) or network_place."),
  entity_type: z.enum(["GUILD", "COMPANY"]).optional().describe("For an acteur already on changethegame (found with find_existing)."),
  entity_id: z.string().uuid().optional().describe("Its id, from find_existing. Leave out when it is not on changethegame: the user creates its page (awaiting the organisation's claim) and adds it with one click, or finds it if it exists by then."),
  url: z.string().trim().max(500).regex(/^https:\/\//).optional().describe("For an acteur or a projet: its own website."),
});
export type ProposalItem = z.infer<typeof proposalItemSchema>;

export interface AssistantProposal {
  id: string;
  quest_id: string | null;
  guild_id?: string | null;
  kind: ProposalKind;
  payload: {
    title: string; description?: string; category?: string; resource_kind?: string;
    nature?: string; route?: "create" | "propose"; activated?: boolean; role?: string; entity_type?: string; entity_id?: string; url?: string;
  } & Partial<Omit<MethodologyProposalPayload, "title" | "description">>;
  source_visibility?: "public" | "interne";
  source: string | null;
  assistant: string | null;
  origin: "conversation" | "veille" | "space2";
  status: "pending" | "applied" | "auto_applied" | "dismissed" | "a_inviter";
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
  return AUTO_KINDS.filter((k) => raw.includes(k));
}

/** L'assistant peut-il publier cette proposition sans la personne ? (la base vérifie la même règle) */
export function mayAutoApply(
  p: { kind: string; source_visibility?: string } = ANY(),
  settings: { auto_kinds?: unknown; auto_internal?: unknown } | null | undefined = ANY(),
): boolean {
  if (!autoKinds(settings).includes(p.kind as ProposalKind)) return false;
  return p.source_visibility !== "interne" || settings?.auto_internal === true;
}

/**
 * Le texte d'invitation d'un acteur, à envoyer par la personne elle-même. Avec l'adresse de sa page (créée ou déjà
 * là), il l'invite à la revendiquer pour la compléter et confirmer le lien ; sans page, à se présenter.
 */
export function invitationText(name: string = "", target: string = "", site: string = "https://changethegame.xyz", page: string = ""): string {
  if (page) {
    return `Bonjour ${name},\n\nNous avons ajouté votre structure à « ${target} » sur changethegame, la plateforme où nous coordonnons nos projets. ` +
      `Sa page vous attend : ${page}\nDemandez à la gérer depuis cette page pour la compléter et confirmer le lien.\n\nÀ bientôt !`;
  }
  return `Bonjour ${name},\n\nNous vous citons comme acteur de « ${target} » sur changethegame, la plateforme où nous coordonnons nos projets. ` +
    `Vous pouvez y présenter votre structure et la relier à ce projet : ${site}/initiative\n\nÀ bientôt !`;
}

/** Où voir ce qui a été publié. */
export function appliedHref(p: Pick<AssistantProposal, "kind" | "quest_id"> & Partial<Pick<AssistantProposal, "guild_id" | "applied_id" | "payload">>): string {
  if (p.kind === "methodologie") return p.payload?.slug ? `/methodologies/${p.payload.slug}` : "/explore?tab=methodologies";
  // Projet : la quête créée (brouillon de l'admin, ou activée tout de suite parce que la personne administre la guilde),
  // sinon la guilde, où la proposition attend sa coordination.
  if (p.kind === "projet") {
    return (p.payload?.route === "create" || p.payload?.activated) && p.applied_id ? `/quests/${p.applied_id}` : `/guilds/${p.guild_id}`;
  }
  if (p.kind === "acteur" && p.payload?.entity_id) {
    return `${p.payload.entity_type === "GUILD" ? "/guilds/" : "/companies/"}${p.payload.entity_id}`;
  }
  if (!p.quest_id) return `/guilds/${p.guild_id}`;
  const base = `/quests/${p.quest_id}`;
  if (p.kind === "acteur") return base;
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
  // Ce que la publication ajoute à la proposition (une quête activée tout de suite).
  let payloadPatch: AssistantProposal["payload"] | null = null;
  if (p.kind === "methodologie") {
    // Toujours validée à la main ; la base décide avec les droits de la personne (create_methodology, create_variant).
    if (auto) throw new Error("methodologies are always validated by hand");
    const created = await createProposedMethodology(client, p.payload as MethodologyProposalPayload);
    const { data: marked, error: markError } = await client.from("assistant_proposals")
      .update({ status: "applied", applied_id: created.id, decided_at: new Date().toISOString(), payload: { ...p.payload, slug: created.slug } })
      .eq("id", p.id).select("id");
    if (markError || !marked?.length) throw markError ?? new Error("proposal not marked");
    return created.id;
  }
  if (p.kind === "projet") {
    if (auto) throw new Error("projects are always validated by hand");
    if (p.payload.route === "create") {
      // Admin de la guilde : la quête naît en brouillon, la personne la complète avant de la montrer.
      const { data, error } = await client.from("quests").insert({
        title, description: description ?? null, status: "OPEN", monetization_type: "FREE", reward_xp: 100, is_featured: false,
        created_by_user_id: userId, guild_id: p.guild_id, is_draft: true,
        quest_nature: p.payload.nature === "idee" ? "IDEA" : p.payload.nature === "mission" ? "MISSION" : "PROJECT",
        payout_user_id: userId, price_currency: "EUR",
      }).select("id").single();
      if (error) throw error;
      appliedId = data.id;
      await client.from("quest_hosts").insert({ quest_id: appliedId, entity_type: "GUILD", entity_id: p.guild_id, role: "PRIMARY", created_by_user_id: userId });
      await client.from("quest_affiliations").insert({ quest_id: appliedId, entity_type: "GUILD", entity_id: p.guild_id, created_by_user_id: userId });
    } else {
      // Sinon la coordination de la guilde active ou refuse (processus du 8/12). Devenue admin de la guilde entre-temps,
      // la personne n'attend pas sa propre validation : la quête naît tout de suite (PA, 2026-12-15), et c'est elle
      // qu'on retient comme publiée.
      const { data, error } = await client.rpc("propose_guild_quest", {
        p_guild_id: p.guild_id, p_title: title, p_description: description ?? null, p_why: p.source ?? null, p_assistant: p.assistant ?? null,
      });
      if (error) throw error;
      appliedId = data;
      const outcome = await readGuildQuestProposal(client, data ? String(data) : "");
      if (outcome.questId) {
        appliedId = outcome.questId;
        payloadPatch = { ...p.payload, activated: true };
      }
    }
  } else if (p.kind === "acteur") {
    if (auto) throw new Error("actors are always validated by hand");
    if (!p.payload.entity_id || !p.payload.entity_type) {
      // Sans fiche connue : rangé parmi les acteurs à ajouter au réseau ; sa fiche se crée (ou se retrouve) d'un clic de
      // la personne, jamais ici (add_assistant_actor, PA, 2026-12-14).
      const { data, error } = await client.from("assistant_proposals").update({ status: "a_inviter" }).eq("id", p.id).select("id");
      if (error || !data?.length) throw error ?? new Error("not saved");
      return "";
    }
    const { error } = p.quest_id
      ? await client.rpc("request_quest_link", { p_quest_id: p.quest_id, p_entity_type: p.payload.entity_type, p_entity_id: p.payload.entity_id, p_link_type: p.payload.role ?? "partner" })
      : await client.rpc("request_guild_link", { p_guild_id: p.guild_id, p_entity_type: p.payload.entity_type, p_entity_id: p.payload.entity_id, p_link_type: p.payload.role ?? "member" });
    if (error) throw error;
    appliedId = p.payload.entity_id;
  } else if (p.kind === "besoin") {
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
    .update({
      status: auto ? "auto_applied" : "applied", applied_id: appliedId, decided_at: new Date().toISOString(),
      ...(payloadPatch ? { payload: payloadPatch } : {}),
    })
    .eq("id", p.id).select("id");
  if (markError || !marked?.length) throw markError ?? new Error("proposal not marked");
  return appliedId;
}

/** Un acteur que la personne a invité elle-même. Il reste proposé à l'ajout au réseau tant qu'il n'a pas de fiche. */
export async function markInvited(client: any = ANY(), id: string = "") {
  const { data, error } = await client.from("assistant_proposals")
    .update({ status: "applied", decided_at: new Date().toISOString() }).eq("id", id).select("id");
  if (error || !data?.length) throw error ?? new Error("not saved");
}

export async function dismissProposal(client: any = ANY(), id: string = "") {
  const { data, error } = await client.from("assistant_proposals")
    .update({ status: "dismissed", decided_at: new Date().toISOString() }).eq("id", id).select("id");
  if (error || !data?.length) throw error ?? new Error("not dismissed");
}
