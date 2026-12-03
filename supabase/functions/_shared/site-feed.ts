// Ce qu'un flux de site (site-feed, website-feed, public-website/site-feed) a le droit de montrer.
// Ces fonctions lisent avec la clé de service : les politiques de la base ne s'y appliquent pas, il faut donc
// refaire ici le filtre d'un visiteur anonyme, en plus du choix d'exposition de la personne qui tient le site.
import { levelsFrom, type Level } from "./guild-quests.ts";

type Row = Record<string, unknown>;

/** Choix d'exposition : réglage de l'élément, sinon réglage par défaut du propriétaire. Jamais un brouillon. */
export function shownInFeed(item: Row, ownerDefault: boolean): boolean {
  if (item.is_draft === true || item.is_deleted === true) return false;
  const override = String(item.web_visibility_override || "inherit");
  return override === "force_visible" ? true : override === "force_hidden" ? false : ownerDefault;
}

// my_quest_access_levels ne traite que 200 quêtes par appel.
const BATCH = 200;

/**
 * Quêtes du flux : exposées par le site ET ouvertes à tous selon les règles d'accès des quêtes.
 * `levelsFor` donne le niveau d'un visiteur anonyme ; s'il échoue, l'erreur remonte : on ne publie rien au hasard.
 */
export async function feedQuests<T extends Row>(
  quests: T[],
  ownerDefault: boolean,
  levelsFor: (ids: string[]) => Promise<Record<string, Level>>,
): Promise<T[]> {
  const seen = new Set<unknown>();
  const shown = quests.filter((q) => !seen.has(q.id) && (seen.add(q.id), true) && shownInFeed(q, ownerDefault));
  const levels: Record<string, Level> = {};
  for (let i = 0; i < shown.length; i += BATCH) {
    Object.assign(levels, await levelsFor(shown.slice(i, i + BATCH).map((q) => String(q.id))));
  }
  return shown.filter((q) => levels[String(q.id)] === "full");
}

/** Niveaux d'un visiteur anonyme, lus dans la base avec la clé de service (aucune personne connectée). */
export function anonymousLevels(supabaseUrl: string, serviceKey: string): (ids: string[]) => Promise<Record<string, Level>> {
  return levelsFrom({
    rpc: async (name: string, args: unknown): Promise<{ data: unknown; error: { message: string } | null }> => {
      const res = await fetch(`${supabaseUrl}/rest/v1/rpc/${name}`, {
        method: "POST",
        headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" },
        body: JSON.stringify(args),
      });
      return res.ok ? { data: await res.json(), error: null } : { data: null, error: { message: `${name} ${res.status}` } };
    },
  });
}
