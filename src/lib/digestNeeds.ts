/**
 * Besoins de quêtes poussés dans le digest, à côté des rapprochements personnels : ceux des guildes de la
 * personne, les plus récents, les plus suivis, ou un tirage au hasard. Les lignes viennent d'`explore_needs`,
 * qui applique déjà l'accès aux quêtes et masque la démo ; ici on ne fait que choisir et ordonner.
 */

export type DigestMode = "matches" | "guilds" | "recent" | "popular" | "random";
export const DIGEST_MODES: DigestMode[] = ["matches", "guilds", "recent", "popular", "random"];

export interface DigestNeed {
  need_id: string;
  title: string;
  quest_id: string;
  guild_id: string | null;
  created_at: string;
  is_mine: boolean;
}

/** Signaux d'intérêt pour une quête ou un besoin : participants, abonnés, propositions d'aide. */
export interface Popularity { participants: Map<string, number>; followers: Map<string, number>; proposals: Map<string, number> }

export function popularityScore(n: DigestNeed, p: Popularity): number {
  // Une proposition d'aide sur ce besoin précis compte plus qu'un intérêt général pour la quête.
  return 3 * (p.proposals.get(n.need_id) ?? 0) + 2 * (p.participants.get(n.quest_id) ?? 0) + (p.followers.get(n.quest_id) ?? 0);
}

function seededShuffle<T>(rows: T[], seed: number): T[] {
  const out = [...rows];
  let state = seed >>> 0;
  for (let i = out.length - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = Math.floor((state / 4294967296) * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Une quête n'occupe qu'une place en tête : ses autres besoins passent après ceux des autres quêtes. */
function onePerQuestFirst<T extends DigestNeed>(rows: T[]): T[] {
  const seen = new Set<string>();
  const first: T[] = [], later: T[] = [];
  for (const r of rows) {
    (seen.has(r.quest_id) ? later : first).push(r);
    seen.add(r.quest_id);
  }
  return [...first, ...later];
}

export function selectDigestNeeds<T extends DigestNeed>(
  rows: readonly T[],
  mode: Exclude<DigestMode, "matches">,
  opts: { guildIds?: ReadonlySet<string>; popularity?: Popularity; seed?: number },
): T[] {
  // Ses propres besoins, on les connaît déjà.
  let list = rows.filter((r) => !r.is_mine);
  const newest = (a: T, b: T) => b.created_at.localeCompare(a.created_at);
  if (mode === "guilds") {
    list = list.filter((r) => !!r.guild_id && !!opts.guildIds?.has(r.guild_id)).sort(newest);
  } else if (mode === "recent") {
    list = [...list].sort(newest);
  } else if (mode === "popular") {
    const p = opts.popularity;
    list = p ? list.filter((r) => popularityScore(r, p) > 0).sort((a, b) => popularityScore(b, p) - popularityScore(a, p) || newest(a, b)) : [];
  } else {
    list = seededShuffle(list, opts.seed ?? 1);
  }
  return onePerQuestFirst(list);
}
