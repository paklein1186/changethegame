import { supabase } from "@/integrations/supabase/client";
import { isPodActivity, isPodType } from "@/lib/hiddenPods";

/**
 * Le Fil (PA, 2026-12-14) : un seul fil chronologique lu par `fil_stream` (SECURITY INVOKER, une requête par page) qui
 * mêle publications et nouvelles de quête, interactions des personnes, nouvelles quêtes et nouvelles structures.
 * Ce module garde la logique pure : adresses (`?scope=`, `?kinds=`, anciennes `?view=`), dédoublonnage, regroupement
 * et liens. La base décide de ce que la personne voit ; l'écran ne fait que l'afficher.
 */

export type FilScope = "all" | "following";
/** Sortes que l'on filtre (puces) ; « posts » couvre publications et nouvelles de quête. */
export type FilKindFilter = "posts" | "interactions" | "quests" | "entities";
/** Sorte d'une ligne rendue par la base. */
export type FilItemKind = "post" | "quest_update" | "interaction" | "new_quest" | "new_entity";

export const FIL_KIND_FILTERS: readonly FilKindFilter[] = ["posts", "interactions", "quests", "entities"];
export const FIL_PAGE_SIZE = 30;

export interface FilItem {
  item_key: string;
  kind: FilItemKind;
  item_id: string;
  created_at: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_avatar: string | null;
  /** Interaction : son type (guild_joined…) ; publication : où elle a été écrite (GUILD_DISCUSSION…) ;
   *  nouvelle structure : guild, place, network ou company. */
  action: string | null;
  title: string | null;
  target_type: string | null;
  target_id: string | null;
  target_name: string | null;
  parent_id: string | null;
  excerpt: string | null;
  image_url: string | null;
  place_type: string | null;
  place_id: string | null;
  place_name: string | null;
}

export interface FilFilters {
  scope: FilScope;
  kinds: FilKindFilter[];
  source: string | null;
  topicIds: string[];
  territoryIds: string[];
  search: string;
  media: string | null;
}

export const DEFAULT_FIL_FILTERS: FilFilters = {
  scope: "all", kinds: [...FIL_KIND_FILTERS], source: null, topicIds: [], territoryIds: [], search: "", media: null,
};

function parseKinds(raw: string | null): FilKindFilter[] | null {
  if (!raw) return null;
  const kinds = raw.split(",").map((k) => k.trim()).filter((k): k is FilKindFilter => (FIL_KIND_FILTERS as readonly string[]).includes(k));
  return kinds.length ? FIL_KIND_FILTERS.filter((k) => kinds.includes(k)) : null;
}

/**
 * Portée et sortes lues dans l'adresse. Les anciennes vues restent valables (notifications, home, Réseau) :
 * `?view=following` → Mes suivis, `?view=activity` → Interactions, `?view=posts` → Publications.
 */
export function filStateFromSearch(params: URLSearchParams): { scope: FilScope; kinds: FilKindFilter[] } {
  const view = params.get("view");
  const scopeParam = params.get("scope");
  let scope: FilScope = scopeParam === "following" ? "following" : "all";
  let kinds = parseKinds(params.get("kinds"));
  if (!scopeParam && view === "following") scope = "following";
  if (!kinds && view === "activity") kinds = ["interactions"];
  if (!kinds && view === "posts") kinds = ["posts"];
  return { scope, kinds: kinds ?? [...FIL_KIND_FILTERS] };
}

/** Adresse du Fil pour une portée et des sortes : rien quand c'est le Fil par défaut ; garde `?post=`. */
export function filSearchFromState(state: { scope: FilScope; kinds: FilKindFilter[] }, current?: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams();
  const post = current?.get("post");
  if (post) next.set("post", post);
  if (state.scope === "following") next.set("scope", "following");
  const kinds = FIL_KIND_FILTERS.filter((k) => state.kinds.includes(k));
  if (kinds.length && kinds.length < FIL_KIND_FILTERS.length) next.set("kinds", kinds.join(","));
  return next;
}

/** Bascule une puce de sorte ; la dernière ne s'éteint pas (un Fil vide n'aide personne). */
export function toggleFilKind(kinds: FilKindFilter[], kind: FilKindFilter): FilKindFilter[] {
  if (kinds.includes(kind)) return kinds.length === 1 ? kinds : kinds.filter((k) => k !== kind);
  return FIL_KIND_FILTERS.filter((k) => k === kind || kinds.includes(k));
}

/** Les filtres de publication (média) n'ont de sens que pour les publications. */
export function onlyPosts(kinds: FilKindFilter[]): boolean {
  return kinds.length === 1 && kinds[0] === "posts";
}

/** Combien de filtres écartent quelque chose du Fil : sur téléphone, c'est le seul signe qu'un filtre est actif. */
export function countFilFilters(filters: FilFilters): number {
  return (filters.scope === "following" ? 1 : 0)
    + (filters.kinds.length < FIL_KIND_FILTERS.length ? 1 : 0)
    + (filters.search.trim() ? 1 : 0)
    + (filters.source ? 1 : 0)
    + (filters.media ? 1 : 0)
    + filters.topicIds.length
    + filters.territoryIds.length;
}

export async function fetchFilPage(filters: FilFilters, cursor: { before: string; beforeKey: string } | null): Promise<FilItem[]> {
  const { data, error } = await (supabase as any).rpc("fil_stream", {
    p_scope: filters.scope,
    p_kinds: filters.kinds.length ? filters.kinds : null,
    p_limit: FIL_PAGE_SIZE,
    p_before: cursor?.before ?? null,
    p_before_key: cursor?.beforeKey ?? null,
    p_source: filters.source,
    p_topic_ids: filters.topicIds.length ? filters.topicIds : null,
    p_territory_ids: filters.territoryIds.length ? filters.territoryIds : null,
    p_search: filters.search.trim() || null,
    p_media: filters.media,
  });
  if (error) throw error;
  return (data ?? []) as FilItem[];
}

/** Curseur de la page suivante : la dernière ligne, ou rien quand la page n'était pas pleine. */
export function nextFilCursor(page: FilItem[]): { before: string; beforeKey: string } | null {
  if (page.length < FIL_PAGE_SIZE) return null;
  const last = page[page.length - 1];
  return { before: last.created_at, beforeKey: last.item_key };
}

// ─── Pas de redondance ──────────────────────────────────────────────────────

/** Fenêtre dans laquelle deux actions de la même personne sur la même cible n'en font qu'une. */
export const FIL_DEDUP_WINDOW_MS = 60 * 60 * 1000;

const JOIN_ACTIONS = new Set(["guild_joined", "company_joined", "quest_joined"]);

/** Force d'une ligne sur une cible : créer > rejoindre > suivre ; le reste n'est pas comparé. */
function strength(item: FilItem): number {
  if (item.kind === "new_entity" || item.kind === "new_quest") return 3;
  if (item.kind !== "interaction") return 0;
  if (item.action && JOIN_ACTIONS.has(item.action)) return 2;
  if (item.action === "followed") return 1;
  return 0;
}

function targetKey(item: FilItem): string | null {
  const type = (item.target_type ?? "").toLowerCase();
  if (!type || !item.target_id) return null;
  return `${type}:${item.target_id}`;
}

/**
 * Ligne liée à un pod (le rejoindre, le suivre, y publier) : les pods sont masqués partout (décision de PA du
 * 2026-12-15) ; `fil_stream` en renvoie encore, le Fil ne les montre plus.
 */
export function isPodFilItem(item: Pick<FilItem, "action" | "target_type" | "place_type">): boolean {
  return isPodActivity({ action_type: item.action, target_type: item.target_type }) || isPodType(item.place_type) || isPodType(item.action);
}

/**
 * Retire les redites que la base laisse passer d'une page à l'autre : même ligne deux fois, la même action d'une
 * personne sur la même cible dans l'heure (la plus récente reste ; chaque commentaire reste), et, pour une même
 * personne et une même cible dans l'heure, suivre derrière rejoindre et rejoindre ou suivre derrière créer.
 * Les lignes de pods (`isPodFilItem`) sont retirées. Les éléments sont dans l'ordre du Fil (du plus récent au plus
 * ancien) ; l'ordre est gardé.
 */
export function dedupeFilItems(items: FilItem[]): FilItem[] {
  const seen = new Set<string>();
  const unique = items.filter((item) => !isPodFilItem(item)).filter((item) => (seen.has(item.item_key) ? false : (seen.add(item.item_key), true)));
  const time = (item: FilItem) => new Date(item.created_at).getTime();

  return unique.filter((item, index) => {
    const key = targetKey(item);
    if (!key || !item.actor_id) return true;
    const mine = strength(item);
    return !unique.some((other, otherIndex) => {
      if (otherIndex === index || other.actor_id !== item.actor_id || targetKey(other) !== key) return false;
      if (Math.abs(time(other) - time(item)) > FIL_DEDUP_WINDOW_MS) return false;
      const theirs = strength(other);
      if (theirs > mine && mine > 0) return true;
      // La même action deux fois : la plus récente (plus haut dans le Fil) reste.
      return item.kind === "interaction" && other.kind === "interaction" && other.action === item.action
        && item.action !== "comment_created" && otherIndex < index;
    });
  });
}

// ─── Regroupement ───────────────────────────────────────────────────────────

export type FilEntry =
  | { type: "item"; item: FilItem }
  | { type: "group"; id: string; groupKind: string; items: FilItem[] };

/** À partir de combien de lignes semblables à la suite on les regroupe. */
export const FIL_GROUP_MIN = 3;

/** Ce qui rend deux lignes voisines « semblables » ; null : jamais regroupée (publications, nouvelles). */
export function filGroupKey(item: FilItem): string | null {
  if (item.kind === "interaction" && item.actor_id && item.action) {
    const followsPeople = item.action === "followed" && (item.target_type ?? "").toLowerCase() === "user";
    return `interaction:${item.actor_id}:${followsPeople ? "followed_user" : item.action}`;
  }
  if (item.kind === "new_entity") return "new_entity";
  if (item.kind === "new_quest") return `new_quest:${item.parent_id ?? item.actor_id ?? ""}`;
  return null;
}

/** Nom de groupe (clé i18n `fil.group.*`) : followed_user, guild_joined…, new_entity, new_quest. */
export function filGroupKind(key: string): string {
  if (key.startsWith("interaction:")) return key.split(":").pop() ?? "interaction";
  return key.startsWith("new_quest") ? "new_quest" : key;
}

/** Regroupe les suites d'au moins trois lignes semblables à la suite ; toute autre ligne coupe la suite. */
export function groupFilItems(items: FilItem[]): FilEntry[] {
  const entries: FilEntry[] = [];
  let index = 0;
  while (index < items.length) {
    const key = filGroupKey(items[index]);
    let end = index + 1;
    if (key) while (end < items.length && filGroupKey(items[end]) === key) end += 1;
    const run = items.slice(index, end);
    if (key && run.length >= FIL_GROUP_MIN) {
      entries.push({ type: "group", id: `group:${run[0].item_key}`, groupKind: filGroupKind(key), items: run });
    } else {
      run.forEach((item) => entries.push({ type: "item", item }));
    }
    index = end;
  }
  return entries;
}

// ─── Liens et textes ────────────────────────────────────────────────────────

const ROUTES: Record<string, string> = {
  guild: "/guilds", company: "/companies", quest: "/quests", course: "/courses",
  service: "/services", user: "/users", territory: "/territories", event: "/events",
};

/** Où mène la cible d'une ligne (ou null si elle n'a pas de page). */
export function filTargetLink(item: Pick<FilItem, "target_type" | "target_id" | "parent_id">): string | null {
  const type = (item.target_type ?? "").toLowerCase();
  if (!item.target_id) return null;
  if (type === "post") return `/feed?post=${item.target_id}`;
  if (type === "quest_update") return item.parent_id ? `/quests/${item.parent_id}?tab=updates` : null;
  if (type === "quest_proposal") return item.parent_id ? `/quests/${item.parent_id}` : null;
  const route = ROUTES[type];
  return route ? `${route}/${item.target_id}` : null;
}

/** Où mène le lieu d'une ligne (guilde, quête, organisation, territoire, mur). */
export function filPlaceLink(item: Pick<FilItem, "place_type" | "place_id">): string | null {
  if (!item.place_id || !item.place_type) return null;
  const route = ROUTES[item.place_type.toLowerCase()];
  return route ? `${route}/${item.place_id}` : null;
}

const KNOWN_ACTIONS = new Set([
  "guild_joined", "company_joined", "quest_joined", "quest_highlighted", "followed",
  "post_upvoted", "comment_created", "course_enrolled", "event_registered", "quest_funded",
]);

/** Clé i18n du verbe d'une interaction (`fil.action.*`) ; un abonnement dit ce qui est suivi. */
export function filActionKey(item: Pick<FilItem, "action" | "target_type">): string {
  const action = item.action && KNOWN_ACTIONS.has(item.action) ? item.action : "other";
  if (action === "followed") {
    const type = (item.target_type ?? "").toLowerCase();
    return type === "user" ? "fil.action.followed_user" : "fil.action.followed";
  }
  return `fil.action.${action}`;
}

/** Clé i18n de la sorte de structure (`fil.entity.*`). */
export function filEntityKey(action: string | null): string {
  return `fil.entity.${action === "place" || action === "network" || action === "company" ? action : "guild"}`;
}
