/**
 * « Faire connaître mon initiative » (décisions de PA du 11/12) : la personne dit d'abord ce qu'elle porte (nom,
 * nature, une phrase, son territoire), puis ouvre son compte par Google ou par e-mail, sans qu'on lui demande son nom ;
 * l'initiative est créée aussitôt le compte ouvert, avec les mêmes écritures qu'une création à la main. Le prénom et
 * le nom viennent juste après, le reste (photo, LinkedIn, centres d'intérêt) dans « Mes parcours ».
 *
 * Avant le compte, rien n'est écrit en base : ce qu'elle a tapé reste dans son navigateur (`localStorage`), sept
 * jours au plus. Une fiche publique qui porte déjà ce nom est proposée d'abord, pour la rejoindre ou la revendiquer
 * plutôt que d'en créer une seconde.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export const INITIATIVE_KINDS = ["project", "mission", "network", "place", "structure"] as const;
export type InitiativeKind = (typeof INITIATIVE_KINDS)[number];
export type InitiativeEntity = "quest" | "guild" | "company";

export interface PendingInitiative {
  kind: InitiativeKind;
  name: string;
  /** Une phrase écrite par la personne ; vide plutôt qu'un texte de remplissage. */
  pitch: string;
  territoryId: string | null;
  territoryName: string | null;
  savedAt: string;
  /** Fiche importée que la personne a reconnue comme la sienne : on la revendique au lieu d'en créer une. */
  claimGuildId?: string | null;
  /** Rempli une fois la fiche créée (ou revendiquée) : un rechargement de la page ne la recrée pas. */
  created?: { entity: InitiativeEntity; id: string } | null;
}

const KEY = "pendingInitiative";
const MAX_AGE_MS = 7 * 24 * 3600 * 1000;
export const NAME_MAX = 120;
export const PITCH_MAX = 280;

/**
 * Un projet et une mission deviennent une quête ; un réseau, un collectif ou un lieu une guilde (les lieux du site,
 * tiers-lieux et fermes importés compris, sont des guildes) ; seule une structure juridique devient une organisation.
 */
export function entityFor(kind: InitiativeKind): InitiativeEntity {
  if (kind === "network" || kind === "place") return "guild";
  if (kind === "structure") return "company";
  return "quest";
}

/** Les deux portes de la home : porter une initiative, ou animer une communauté ou un lieu. */
export type InitiativeDoor = "initiative" | "community";
export const KINDS_BY_DOOR: Record<InitiativeDoor, InitiativeKind[]> = {
  initiative: ["project", "mission", "structure"],
  community: ["network", "place", "structure"],
};

export function isInitiativeKind(value: unknown): value is InitiativeKind {
  return typeof value === "string" && (INITIATIVE_KINDS as readonly string[]).includes(value);
}

/** Lit ce qui a été tapé avant le compte ; rien s'il est absent, abîmé ou plus vieux de sept jours. */
export function parsePendingInitiative(raw: string | null, now = Date.now()): PendingInitiative | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw);
    if (!p || !isInitiativeKind(p.kind) || typeof p.name !== "string" || !p.name.trim()) return null;
    const saved = Date.parse(p.savedAt);
    if (!Number.isFinite(saved) || now - saved > MAX_AGE_MS) return null;
    const created = p.created && typeof p.created.id === "string" && ["quest", "guild", "company"].includes(p.created.entity)
      ? { entity: p.created.entity as InitiativeEntity, id: p.created.id }
      : null;
    return {
      kind: p.kind,
      name: p.name.trim().slice(0, NAME_MAX),
      pitch: typeof p.pitch === "string" ? p.pitch.trim().slice(0, PITCH_MAX) : "",
      territoryId: typeof p.territoryId === "string" ? p.territoryId : null,
      territoryName: typeof p.territoryName === "string" ? p.territoryName : null,
      claimGuildId: typeof p.claimGuildId === "string" ? p.claimGuildId : null,
      savedAt: p.savedAt,
      created,
    };
  } catch {
    return null;
  }
}

export function readPendingInitiative(): PendingInitiative | null {
  try {
    return parsePendingInitiative(localStorage.getItem(KEY));
  } catch {
    return null;
  }
}

export function savePendingInitiative(p: Omit<PendingInitiative, "savedAt"> & { savedAt?: string }): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...p, savedAt: p.savedAt ?? new Date().toISOString() }));
  } catch { /* stockage indisponible : la création se fera depuis le formulaire habituel */ }
}

export function clearPendingInitiative(): void {
  try { localStorage.removeItem(KEY); } catch { /* rien */ }
}

/** Où finir la création une fois le compte ouvert (connexion Google ou lien par e-mail reviennent sur la home). */
export const INITIATIVE_FINISH_PATH = "/initiative/creer";

/** Une initiative attend sa création : la home et la sortie de connexion y mènent, avant l'onboarding. */
export function initiativeWaiting(p: PendingInitiative | null): boolean {
  return !!p && !p.created;
}

export function entityPath(created: { entity: InitiativeEntity; id: string }): string {
  if (created.entity === "guild") return `/guilds/${created.id}`;
  if (created.entity === "company") return `/companies/${created.id}`;
  return `/quests/${created.id}`;
}

/** Ce qu'il faut pour ouvrir la page de la fiche une fois créée. */
export interface CreatedInitiative { entity: InitiativeEntity; id: string }

/**
 * Crée la fiche avec les écritures d'une création à la main (QuestCreate, validation d'intégration,
 * OrganizationOnboarding), donc avec les droits de la personne : quête dont elle est responsable, guilde dont elle
 * est admin, organisation dont elle est propriétaire. Le logo, l'image et le reste restent vides tant qu'elle ne
 * les a pas donnés.
 */
export async function createInitiative(client: SupabaseClient, userId: string, p: PendingInitiative): Promise<CreatedInitiative> {
  const entity = entityFor(p.kind);
  const name = p.name.trim();
  const description = p.pitch.trim() || null;

  if (p.claimGuildId) {
    // Revendiquer : une demande, décidée par qui gère l'agent qui a importé la fiche (jamais admin d'office).
    const { error } = await client.rpc("claim_auto_guild" as never, { p_guild_id: p.claimGuildId, p_message: description ?? undefined } as never);
    if (error) throw error;
    return { entity: "guild", id: p.claimGuildId };
  }

  if (entity === "guild") {
    const { data, error } = await client.from("guilds").insert({
      name,
      description,
      logo_url: null,
      type: p.kind === "place" ? "GUILD" : "COLLECTIVE",
      is_physical_place: p.kind === "place",
      is_draft: false,
      is_approved: false,
      created_by_user_id: userId,
    } as never).select("id").single();
    if (error) throw error;
    const id = (data as { id: string }).id;
    const { error: memErr } = await client.from("guild_members").insert({ guild_id: id, user_id: userId, role: "ADMIN" } as never);
    if (memErr) throw memErr;
    if (p.territoryId) {
      await client.from("guild_territories").insert({ guild_id: id, territory_id: p.territoryId, is_primary: true } as never);
    }
    return { entity, id };
  }

  if (entity === "company") {
    const { data, error } = await client.from("companies").insert({
      name,
      description,
      logo_url: null,
      contact_user_id: userId,
      org_type: "other",
    } as never).select("id").single();
    if (error) throw error;
    const id = (data as { id: string }).id;
    const { error: memErr } = await client.from("company_members").insert({ company_id: id, user_id: userId, role: "owner" } as never);
    if (memErr) throw memErr;
    if (p.territoryId) {
      await client.from("company_territories").insert({ company_id: id, territory_id: p.territoryId } as never);
    }
    return { entity, id };
  }

  const { data, error } = await client.from("quests").insert({
    title: name,
    description,
    status: p.kind === "mission" ? "OPEN" : "IN_PROGRESS",
    monetization_type: "FREE",
    reward_xp: 100,
    is_featured: false,
    created_by_user_id: userId,
    is_draft: false,
    payout_user_id: userId,
    price_currency: "EUR",
  } as never).select("id").single();
  if (error) throw error;
  const id = (data as { id: string }).id;
  const { error: partErr } = await client.from("quest_participants").insert({ quest_id: id, user_id: userId, role: "OWNER", status: "ACTIVE" } as never);
  if (partErr) throw partErr;
  if (p.territoryId) {
    await client.from("quest_territories").insert({ quest_id: id, territory_id: p.territoryId } as never);
  }
  return { entity, id };
}

/** Une fiche publique au nom proche : la rejoindre, ou la revendiquer si elle a été importée et personne ne l'a prise. */
export interface SimilarInitiative {
  entity: "guild" | "quest";
  id: string;
  name: string;
  claimable: boolean;
}

/**
 * Fiches publiques au nom proche (guildes, lieux importés compris, et quêtes), lues avec les droits du visiteur :
 * avant le compte, seulement ce que tout le monde voit.
 */
export async function findSimilarInitiatives(client: SupabaseClient, name: string): Promise<SimilarInitiative[]> {
  const words = searchWords(name);
  if (words.length === 0) return [];
  const or = (col: string) => words.map((w) => `${col}.ilike.%${w}%`).join(",");
  const [guilds, quests] = await Promise.all([
    client.from("guilds").select("id, name, auto_created_by_agent_id, claimed_at").eq("is_deleted", false).or(or("name")).limit(8),
    client.from("quests").select("id, title").eq("is_deleted", false).eq("is_draft", false).or(or("title")).limit(5),
  ]);
  const rows: SimilarInitiative[] = [
    ...((guilds.data ?? []) as { id: string; name: string; auto_created_by_agent_id: string | null; claimed_at: string | null }[])
      .map((g) => ({ entity: "guild" as const, id: g.id, name: g.name, claimable: !!g.auto_created_by_agent_id && !g.claimed_at })),
    ...((quests.data ?? []) as { id: string; title: string }[]).map((q) => ({ entity: "quest" as const, id: q.id, name: q.title, claimable: false })),
  ];
  return rankSimilar(rows, name).slice(0, 6);
}

/** Les plus proches d'abord : tous les mots présents, puis le nombre de mots en commun. */
export function rankSimilar(rows: SimilarInitiative[], name: string): SimilarInitiative[] {
  const words = searchWords(name);
  const score = (r: SimilarInitiative) => {
    const hay = searchWords(r.name);
    // Au début d'un mot (« ferme » trouve « fermes », « bout » ne trouve pas « debout »).
    return words.filter((w) => hay.some((h) => h.startsWith(w) || w.startsWith(h))).length;
  };
  // Deux mots en commun dès que le nom en a deux : un seul mot partagé (« ferme ») ramenait des fiches sans rapport.
  const needed = Math.min(2, words.length);
  return rows.map((r) => ({ r, s: score(r) })).filter((x) => x.s > 0 && x.s >= needed).sort((a, b) => b.s - a.s || a.r.name.localeCompare(b.r.name)).map((x) => x.r);
}

/** Les mots du nom qui comptent pour chercher (trois lettres et plus, sans « la », « de »…). */
export function searchWords(name: string): string[] {
  const stop = new Set(["les", "des", "une", "aux", "pour", "the", "and", "asbl", "sprl", "srl", "sas", "sarl", "association",
    "projet", "project", "test", "reseau", "network", "collectif", "collective", "groupe", "group", "mission"]);
  return [...new Set(name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !stop.has(w)))].slice(0, 3);
}
