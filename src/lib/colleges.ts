/**
 * Collèges de la coopérative (décisions PA, 2026-12-14) : un·e sociétaire (personne ou organisation, part A ou C
 * agréée) siège dans trois maisons au plus, change de collège une fois par an (le premier choix est libre, remplir une place
 * libre n'est pas un changement). La base décide de tout (`choose_colleges`, `my_college_seats`,
 * migration 20270117200000_college_seats.sql) ; ces fonctions ne servent qu'à l'affichage.
 */
import { supabase } from "@/integrations/supabase/client";

/** Trois sièges par sociétaire A ou C, quel que soit le nombre de parts. */
export const MAX_COLLEGE_SEATS = 3;

export type ShareClass = "A" | "B" | "C";

/**
 * Les trois classes de parts (décisions PA, 2026-12-14) : prix, voix en AG (par personne, pas par part) et sièges
 * de collège. Mêmes règles que `college_holder_shares` / `college_holder_votes` en base.
 */
export const SHARE_CLASSES: Record<ShareClass, { price: number; votes: number; seats: number }> = {
  B: { price: 10, votes: 1, seats: 0 },
  C: { price: 3000, votes: 2, seats: MAX_COLLEGE_SEATS },
  A: { price: 25000, votes: 3, seats: MAX_COLLEGE_SEATS },
};

const isShareClass = (c: string): c is ShareClass => c === "A" || c === "B" || c === "C";

/** Une part B ne porte aucun siège ; A et C en ouvrent trois. */
export function classCarriesSeats(shareClass: string): boolean {
  return isShareClass(shareClass) && SHARE_CLASSES[shareClass].seats > 0;
}

/** Voix d'un·e sociétaire : celle de sa classe agréée la plus haute, jamais une somme ; 0 sans part agréée. */
export function voteWeight(admittedClasses: string[]): number {
  return admittedClasses.reduce((max, c) => (isShareClass(c) ? Math.max(max, SHARE_CLASSES[c].votes) : max), 0);
}

export type CollegeSeat = {
  id: string;
  topic_id: string;
  topic_name: string;
  topic_slug: string;
  seat_user_id: string;
  chosen_at: string;
};

export type CollegeHolder = {
  kind: "person" | "company";
  company_id: string | null;
  company_name: string | null;
  /** Parts A ou C agréées et non remboursées (celles qui ouvrent des sièges). */
  shares: number;
  /** Peut choisir les maisons : soi, ou admin de l'organisation. */
  can_manage: boolean;
  designated_user_id: string | null;
  designated_name: string | null;
  /** Date à partir de laquelle un siège peut être retiré ; null : choix libre. */
  next_change_at: string | null;
  /** Membres de l'organisation (admins seulement), pour désigner la personne qui siège. */
  members: { user_id: string; name: string | null }[] | null;
  seats: CollegeSeat[];
};

export type House = { id: string; name: string; slug: string };

/** Places encore libres. */
export function seatsLeft(activeSeats: number): number {
  return Math.max(0, MAX_COLLEGE_SEATS - activeSeats);
}

/** Maisons ajoutées et retirées entre la composition actuelle et celle voulue. */
export function diffColleges(current: string[], wanted: string[]): { added: string[]; removed: string[] } {
  const cur = new Set(current);
  const want = new Set(wanted);
  return {
    added: [...want].filter((id) => !cur.has(id)),
    removed: [...cur].filter((id) => !want.has(id)),
  };
}

/** Un changement est permis si aucun délai ne court ou si la date est passée. */
export function canChangeNow(nextChangeAt: string | null, now: Date = new Date()): boolean {
  return !nextChangeAt || new Date(nextChangeAt).getTime() <= now.getTime();
}

export type CollegeSelectionProblem = "too_many" | "too_soon" | null;

/**
 * Ce qui empêcherait d'enregistrer la sélection (même règle que `choose_colleges`) : plus de trois maisons, ou un
 * siège retiré avant la date du prochain changement. Ajouter sur une place libre est toujours permis.
 */
export function collegeSelectionProblem(
  current: string[],
  wanted: string[],
  nextChangeAt: string | null,
  now: Date = new Date(),
): CollegeSelectionProblem {
  if (new Set(wanted).size > MAX_COLLEGE_SEATS) return "too_many";
  const { removed } = diffColleges(current, wanted);
  if (removed.length > 0 && !canChangeNow(nextChangeAt, now)) return "too_soon";
  return null;
}

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Recherche dans les maisons, sans tenir compte des accents ni de la casse. */
export function filterHouses<T extends House>(houses: T[], query: string, label: (h: T) => string = (h) => h.name): T[] {
  const q = fold(query);
  if (!q) return houses;
  return houses.filter((h) => fold(label(h)).includes(q) || fold(h.slug).includes(q));
}

const SERVER_ERRORS = [
  "college_no_share",
  "college_too_many",
  "college_unknown_house",
  "college_too_soon",
  "college_no_designated_person",
  "college_not_admin",
  "college_not_member",
] as const;
export type CollegeServerError = (typeof SERVER_ERRORS)[number];

/** Code d'erreur de `choose_colleges` / `designate_college_member` (message de l'exception), sinon null. */
export function collegeServerError(message: string | null | undefined): CollegeServerError | null {
  if (!message) return null;
  return SERVER_ERRORS.find((code) => message.includes(code)) ?? null;
}

/** Lit la réponse de `my_college_seats` en écartant ce qui n'a pas la bonne forme. */
export function parseCollegeHolders(raw: unknown): CollegeHolder[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((h): h is Record<string, unknown> => !!h && typeof h === "object")
    .map((h) => ({
      kind: h.kind === "company" ? "company" : "person",
      company_id: typeof h.company_id === "string" ? h.company_id : null,
      company_name: typeof h.company_name === "string" ? h.company_name : null,
      shares: typeof h.shares === "number" ? h.shares : 0,
      can_manage: h.can_manage === true,
      designated_user_id: typeof h.designated_user_id === "string" ? h.designated_user_id : null,
      designated_name: typeof h.designated_name === "string" ? h.designated_name : null,
      next_change_at: typeof h.next_change_at === "string" ? h.next_change_at : null,
      members: Array.isArray(h.members) ? (h.members as CollegeHolder["members"]) : null,
      seats: Array.isArray(h.seats) ? (h.seats as CollegeSeat[]) : [],
    }));
}

// Fonctions récentes, pas encore dans les types générés.
const rpc = (name: string, args?: Record<string, unknown>) =>
  (supabase as unknown as { rpc: (n: string, a?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }> }).rpc(name, args);

export async function fetchMyCollegeSeats(): Promise<CollegeHolder[]> {
  const { data, error } = await rpc("my_college_seats");
  if (error) throw new Error(error.message);
  return parseCollegeHolders(data);
}

export async function chooseColleges(topicIds: string[], companyId: string | null): Promise<void> {
  const { error } = await rpc("choose_colleges", { p_topic_ids: topicIds, p_company_id: companyId });
  if (error) throw new Error(error.message);
}

export async function designateCollegeMember(companyId: string, userId: string): Promise<void> {
  const { error } = await rpc("designate_college_member", { p_company_id: companyId, p_user_id: userId });
  if (error) throw new Error(error.message);
}

/** Voix en AG de la personne connectée (`cooperative_vote_weight`), 0 si la base ne répond pas. */
export async function fetchMyVoteWeight(userId: string): Promise<number> {
  const { data, error } = await rpc("cooperative_vote_weight", { p_user: userId });
  if (error) return 0;
  return typeof data === "number" ? data : 0;
}
