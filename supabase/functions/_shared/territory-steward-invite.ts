/**
 * Inviter quelqu'un à rejoindre les stewards d'un territoire, par son e-mail (décisions de PA du 2026-12-15).
 * Utilisé par la fonction edge invite-territory-steward :
 *   1. l'appelant doit pouvoir inviter (steward du territoire ou admin de la plateforme), lu avec ses propres droits
 *      (can_manage_territory_stewards) avant toute recherche : un compte qui n'a pas ce droit n'apprend rien ;
 *   2. la clé de service sert seulement à retrouver le compte par son e-mail (get_user_id_by_email, réservée au
 *      serveur), jamais à écrire ;
 *   3. l'invitation est écrite par invite_territory_steward, appelée avec les droits de l'appelant : la base revérifie,
 *      dépose une invitation en attente et prévient la personne, qui accepte ou refuse. Aucun lien n'est créé ici.
 * La réponse est la même que l'adresse corresponde à un compte ou non (déjà steward, déjà invitée, inconnue…).
 *
 * Sans dépendance Deno : testé par src/lib/__tests__/territoryStewardInvite.test.ts.
 */

interface DbError {
  message?: string;
  code?: string;
}

/** Le minimum dont on a besoin d'un client Supabase. */
export interface InviteDb {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: DbError | null }>;
}

export interface InviteResult {
  status: number;
  body: Record<string, unknown>;
}

export const INVITE_SENT_MESSAGE = "If a matching account exists, the invitation has been sent.";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Ce que la base peut refuser sans que l'inviteur doive en savoir plus que « envoyé si le compte existe ». */
const SILENT_REFUSALS = /already_steward|own_invitation|Profile not found/;

export function normaliseInviteEmail(email: unknown): string | null {
  if (typeof email !== "string") return null;
  const trimmed = email.trim().toLowerCase();
  return trimmed.length <= 320 && EMAIL.test(trimmed) ? trimmed : null;
}

function firstUserId(data: unknown): string | null {
  const row = Array.isArray(data) ? data[0] : data;
  const id = row && typeof row === "object" ? (row as { id?: unknown }).id : row;
  return typeof id === "string" && UUID.test(id) ? id : null;
}

export async function inviteTerritorySteward(
  db: { service: InviteDb; caller: InviteDb },
  callerId: string,
  input: { email?: unknown; territory_id?: unknown },
): Promise<InviteResult> {
  const email = normaliseInviteEmail(input.email);
  const territoryId = typeof input.territory_id === "string" && UUID.test(input.territory_id) ? input.territory_id : null;
  if (!email || !territoryId) return { status: 400, body: { error: "Missing fields", code: "missing_fields" } };

  const allowed = await db.caller.rpc("can_manage_territory_stewards", { p_territory: territoryId, p_user: callerId });
  if (allowed.error) return { status: 500, body: { error: "Check failed", code: "failed" } };
  if (allowed.data !== true) return { status: 403, body: { error: "Not authorized as steward", code: "not_allowed" } };

  const sent: InviteResult = { status: 200, body: { ok: true, message: INVITE_SENT_MESSAGE } };
  const found = await db.service.rpc("get_user_id_by_email", { lookup_email: email });
  if (found.error) return { status: 500, body: { error: "Lookup failed", code: "failed" } };
  const userId = firstUserId(found.data);
  if (!userId) return sent;

  const invited = await db.caller.rpc("invite_territory_steward", { p_territory_id: territoryId, p_user_id: userId });
  if (!invited.error) return sent;
  const text = `${invited.error.code ?? ""} ${invited.error.message ?? ""}`;
  if (SILENT_REFUSALS.test(text)) return sent;
  if (/too_many_invitations|54000/.test(text)) {
    return { status: 429, body: { error: "Too many invitations today", code: "too_many_invitations" } };
  }
  if (/42501|not_allowed/.test(text)) return { status: 403, body: { error: "Not authorized as steward", code: "not_allowed" } };
  return { status: 500, body: { error: "Invitation failed", code: "failed" } };
}
