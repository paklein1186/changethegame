/**
 * Quêtes mises en avant sur l'accueil public (décision de PA du 26/12, audit design) : une vraie couverture, une
 * description, au moins deux participants, et aucune quête interne à la plateforme (« Debug existing features »,
 * « Beta test the whole platform » : celles de la guilde Changethegame elle-même).
 */
export const PLATFORM_GUILD_ID = "662223e6-952d-4e9f-ae54-3eb922472673";
export const SHOWCASE_MIN_PARTICIPANTS = 2;
const MIN_DESCRIPTION = 40;

export interface ShowcaseCandidate {
  cover_image_url?: string | null;
  description?: string | null;
  guild_id?: string | null;
}

export function hasRealCover(url: string | null | undefined): boolean {
  const u = (url ?? "").trim();
  return u.length > 0 && !/dicebear|placeholder|unsplash\.com\/random/i.test(u);
}

export function isShowcaseQuest(q: ShowcaseCandidate, participants: number): boolean {
  return hasRealCover(q.cover_image_url)
    && (q.description ?? "").trim().length >= MIN_DESCRIPTION
    && participants >= SHOWCASE_MIN_PARTICIPANTS
    && q.guild_id !== PLATFORM_GUILD_ID;
}
