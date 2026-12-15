/**
 * Stewards validés (décisions de PA, 2026-12-15) : on ne devient steward d'un territoire que sur une demande acceptée
 * par un steward en place ou, pour un territoire qui n'en a aucun, par un admin de la plateforme, ou en acceptant
 * l'invitation de l'un d'eux. Les écrans ne créent jamais le lien « stewardship » eux-mêmes : la base le refuse
 * (trg_trust_edges_territory_stewardship_guard), seules ces fonctions l'écrivent
 * (20270119160000_territory_stewards_validated.sql).
 */
import { supabase } from "@/integrations/supabase/client";
import { callFunction } from "@/lib/callFunction";

type RpcClient = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message?: string } | null }> };
const client = (): RpcClient => supabase as unknown as RpcClient;

/** Une demande se décide par un steward ou un admin ; une invitation attend la réponse de la personne invitée. */
export const STEWARDSHIP_REQUEST_KIND = "request";
export const STEWARDSHIP_INVITATION_KIND = "invitation";

/** Le statut d'un lien retiré par un admin (trust_status : active, outdated, retracted ; « revoked » n'existe pas). */
export const STEWARDSHIP_REVOKED_STATUS = "retracted" as const;

/** Ce que l'écran dit d'un refus de la base. */
export type StewardshipError =
  | "alreadySteward"
  | "alreadyDecided"
  | "invitationPending"
  | "tooManyInvitations"
  | "notAllowed"
  | "failed";

export function stewardshipError(error: { message?: string | null; code?: string | null } | null | undefined): StewardshipError {
  const text = `${error?.code ?? ""} ${error?.message ?? ""}`;
  if (/already_steward/.test(text)) return "alreadySteward";
  if (/already_decided/.test(text)) return "alreadyDecided";
  if (/invitation_pending/.test(text)) return "invitationPending";
  if (/too_many_invitations|54000/.test(text)) return "tooManyInvitations";
  if (/42501|not_allowed|not found|own stewardship/i.test(text)) return "notAllowed";
  return "failed";
}

export class StewardshipRequestError extends Error {
  readonly reason: StewardshipError;
  constructor(reason: StewardshipError) {
    super(reason);
    this.reason = reason;
  }
}

/** Dépose (ou retrouve) la demande en attente de la personne connectée ; renvoie son identifiant. */
export async function requestTerritoryStewardship(territoryId: string, motivation?: string | null): Promise<string> {
  const { data, error } = await client().rpc("request_territory_stewardship", {
    p_territory_id: territoryId,
    p_motivation: motivation?.trim() ? motivation.trim().slice(0, 1000) : null,
  });
  if (error) throw new StewardshipRequestError(stewardshipError(error));
  return String(data);
}

/**
 * Un steward du territoire (ou un admin de la plateforme) accepte ou refuse une demande ; jamais la sienne, sauf un
 * admin de la plateforme.
 */
export async function decideTerritoryStewardship(requestId: string, approve: boolean): Promise<"approved" | "rejected"> {
  const { data, error } = await client().rpc("decide_territory_stewardship", { p_request_id: requestId, p_approve: approve });
  if (error) throw new StewardshipRequestError(stewardshipError(error));
  return data === "approved" ? "approved" : "rejected";
}

/**
 * Admin › Stewards : une nomination est une demande au nom de la personne, acceptée aussitôt par l'admin, qui peut se
 * nommer lui-même.
 */
export async function assignTerritorySteward(territoryId: string, userId: string): Promise<void> {
  const { error } = await client().rpc("assign_territory_steward", { p_territory_id: territoryId, p_user_id: userId });
  if (error) throw new StewardshipRequestError(stewardshipError(error));
}

/**
 * Un steward du territoire (ou un admin de la plateforme) invite quelqu'un par son e-mail. La fonction serveur retrouve
 * le compte et dépose une invitation que la personne acceptera ou refusera ; la réponse est la même que l'adresse
 * corresponde à un compte ou non.
 */
export async function inviteTerritoryStewardByEmail(territoryId: string, email: string): Promise<void> {
  const { error } = await callFunction<{ ok: boolean }>("invite-territory-steward", {
    email: email.trim().toLowerCase(),
    territory_id: territoryId,
  });
  if (error) throw new StewardshipRequestError(stewardshipError(error));
}

/** « withdrawn » : l'inviteur n'est plus steward du territoire, l'invitation ne vaut plus. */
export type InvitationAnswer = "approved" | "rejected" | "withdrawn";

/** La personne invitée, et elle seule, accepte ou refuse l'invitation. */
export async function respondTerritoryStewardshipInvitation(requestId: string, accept: boolean): Promise<InvitationAnswer> {
  const { data, error } = await client().rpc("respond_territory_stewardship_invitation", { p_request_id: requestId, p_accept: accept });
  if (error) throw new StewardshipRequestError(stewardshipError(error));
  return data === "approved" || data === "withdrawn" ? data : "rejected";
}
