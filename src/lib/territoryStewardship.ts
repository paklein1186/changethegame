/**
 * Stewards validés (décision de PA, 2026-12-15) : on ne devient steward d'un territoire que sur une demande acceptée
 * par un steward en place ou, pour un territoire qui n'en a aucun, par un admin de la plateforme. Les écrans ne
 * créent jamais le lien « stewardship » eux-mêmes : la base le refuse (trg_trust_edges_territory_stewardship_guard),
 * seules ces fonctions l'écrivent (20270119160000_territory_stewards_validated.sql).
 */
import { supabase } from "@/integrations/supabase/client";

type RpcClient = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message?: string } | null }> };
const client = (): RpcClient => supabase as unknown as RpcClient;

/** Ce que l'écran dit d'un refus de la base. */
export type StewardshipError = "alreadySteward" | "alreadyDecided" | "notAllowed" | "failed";

export function stewardshipError(error: { message?: string; code?: string } | null | undefined): StewardshipError {
  const text = `${error?.code ?? ""} ${error?.message ?? ""}`;
  if (/already_steward/.test(text)) return "alreadySteward";
  if (/already_decided/.test(text)) return "alreadyDecided";
  if (/42501|not_allowed|Request not found|own stewardship/.test(text)) return "notAllowed";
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

/** Un steward du territoire (ou un admin de la plateforme) accepte ou refuse ; jamais sa propre demande. */
export async function decideTerritoryStewardship(requestId: string, approve: boolean): Promise<"approved" | "rejected"> {
  const { data, error } = await client().rpc("decide_territory_stewardship", { p_request_id: requestId, p_approve: approve });
  if (error) throw new StewardshipRequestError(stewardshipError(error));
  return data === "approved" ? "approved" : "rejected";
}

/** Admin › Stewards : une nomination est une demande au nom de la personne, acceptée aussitôt par l'admin. */
export async function assignTerritorySteward(territoryId: string, userId: string): Promise<void> {
  const { error } = await client().rpc("assign_territory_steward", { p_territory_id: territoryId, p_user_id: userId });
  if (error) throw new StewardshipRequestError(stewardshipError(error));
}
