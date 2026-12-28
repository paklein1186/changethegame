/**
 * Rattacher un besoin (décision de PA du 28/12/2026) : « quelqu'un s'en occupe déjà ».
 * Table `quest_need_handlers`, écrite seulement par `attach_need_handler`, `decide_need_handler` et
 * `detach_need_handler` (migration 20270119580000) : l'équipe de la quête et sa guilde sont rattachées d'office,
 * toute autre personne ou guilde reçoit une demande et n'apparaît qu'après avoir accepté.
 */

export type HandlerType = "user" | "guild";
export type HandlerStatus = "pending" | "accepted" | "declined";

export interface NeedHandlerRow {
  id: string;
  need_id: string;
  handler_type: HandlerType;
  handler_id: string;
  status: HandlerStatus;
  requested_by: string | null;
}

export interface NeedHandler extends NeedHandlerRow {
  name: string | null;
  image: string | null;
}

/** Une personne ou une guilde que l'équipe peut désigner. */
export interface HandlerChoice {
  type: HandlerType;
  id: string;
  name: string;
  image: string | null;
  /** Rattachée d'office (équipe, guilde de la quête) : aucune demande n'est envoyée. */
  direct: boolean;
}

export const handlerHref = (h: Pick<NeedHandlerRow, "handler_type" | "handler_id">) =>
  h.handler_type === "guild" ? `/guilds/${h.handler_id}` : `/users/${h.handler_id}`;

/** Le rattachement actif d'un besoin (en attente ou accepté) ; un refus n'en est plus un. */
export function activeHandler<T extends NeedHandlerRow>(rows: T[], needId: string): T | null {
  return rows.find((r) => r.need_id === needId && r.status !== "declined") ?? null;
}

/**
 * Ce que voit une personne sur un rattachement : le nom une fois accepté ; la demande pour les responsables ;
 * de quoi répondre pour la personne sollicitée (ou les admins de la guilde, à qui la base montre la demande).
 */
export function handlerView(row: NeedHandlerRow | null, opts: { canManage: boolean; userId: string | null }):
  "none" | "accepted" | "pending_manager" | "pending_mine" {
  if (!row || row.status === "declined") return "none";
  if (row.status === "accepted") return "accepted";
  if (opts.canManage) return "pending_manager";
  // Une demande en attente n'est lisible que par les responsables et la partie sollicitée (règles de la table).
  return opts.userId ? "pending_mine" : "none";
}

/**
 * L'équipe d'une quête, telle que la base la reconnaît pour un rattachement d'office (quest_member_level >= 4) :
 * le créateur et les participants « equipe » ou « lead », ou sans niveau (participants d'avant le registre).
 */
export function teamMemberIds(
  creatorId: string | null,
  participants: { user_id: string; access_level: string | null; ends_at?: string | null }[],
  now = Date.now(),
): string[] {
  const ids = new Set<string>();
  if (creatorId) ids.add(creatorId);
  for (const p of participants) {
    if (p.access_level !== null && p.access_level !== "equipe" && p.access_level !== "lead") continue;
    if (p.access_level !== null && p.ends_at && new Date(p.ends_at).getTime() <= now) continue;
    ids.add(p.user_id);
  }
  return [...ids];
}

/** Clé de texte d'un refus de la base (need_handler.*), sinon null. */
export function needHandlerErrorKey(message: string | null | undefined): string | null {
  const m = /need_handler\.([a-z_]+)/.exec(message ?? "");
  return m ? m[1] : null;
}
