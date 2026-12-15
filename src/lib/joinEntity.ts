import { supabase } from "@/integrations/supabase/client";

/**
 * Rejoindre une guilde, une organisation ou un pod : la base décide (join_entity, 20270119150000).
 *
 * Les écrans n'écrivent plus dans guild_members / company_members / pod_members ni dans les candidatures : ils
 * appellent join_entity, qui lit l'appelant, applique la règle d'entrée (ouverte, sur candidature, sur invitation)
 * et prévient les admins d'une candidature. Le message affiché suit ce que la base a fait.
 */
export type JoinEntityType = "guild" | "company" | "pod";

/** Ce que la base a fait : inscrit, déjà membre, candidature créée, candidature déjà en attente. */
export type JoinOutcome = "member" | "already_member" | "applied" | "pending";
/** Pourquoi elle a refusé. */
export type JoinRefusal = "invite_required" | "invite_invalid" | "not_found" | "sign_in" | "failed";

/** ok : outcome dit ce qui a été fait ; sinon refusal dit pourquoi (message : le texte brut d'un échec imprévu). */
export interface JoinResult {
  ok: boolean;
  outcome?: JoinOutcome;
  invited?: boolean;
  refusal?: JoinRefusal;
  message?: string;
}

const OUTCOMES: JoinOutcome[] = ["member", "already_member", "applied", "pending"];
const REFUSALS: JoinRefusal[] = ["invite_required", "invite_invalid", "not_found", "sign_in"];

/** Lit la réponse de join_entity (ou son erreur) en un résultat que les écrans traduisent. */
export function readJoinResult(data: unknown, error: { message?: string } | null): JoinResult {
  if (error) {
    const code = (error.message ?? "").trim();
    return { ok: false, refusal: (REFUSALS as string[]).includes(code) ? (code as JoinRefusal) : "failed", message: error.message };
  }
  const row = (data ?? {}) as { status?: string; invited?: boolean };
  if (row.status && (OUTCOMES as string[]).includes(row.status)) {
    return { ok: true, outcome: row.status as JoinOutcome, invited: !!row.invited };
  }
  return { ok: false, refusal: "failed" };
}

export interface JoinOptions {
  answers?: { question: string; answer: string }[];
  inviteToken?: string | null;
}

export async function joinEntity(type: JoinEntityType, id: string, options: JoinOptions = {}): Promise<JoinResult> {
  const { data, error } = await supabase.rpc("join_entity" as never, {
    p_entity_type: type,
    p_entity_id: id,
    p_answers: options.answers ?? null,
    p_invite_token: options.inviteToken ?? null,
  } as never);
  return readJoinResult(data, error);
}

/** true quand la personne fait désormais partie de l'entité (inscrite à l'instant ou déjà membre). */
export const joinedNow = (r: JoinResult) => r.ok && (r.outcome === "member" || r.outcome === "already_member");

/** Clé du message à afficher, sous joinEntity.* (fr.json / en.json). */
export function joinMessageKey(r: JoinResult): string {
  if (r.ok) return `joinEntity.outcome.${r.outcome}`;
  return `joinEntity.refusal.${r.refusal}`;
}

/** Décision d'un admin (hôte pour un pod) sur une candidature : la base inscrit la personne si elle est acceptée. */
export async function decideJoinApplication(type: JoinEntityType, applicationId: string, approve: boolean, note?: string | null) {
  const { data, error } = await supabase.rpc("decide_join_application" as never, {
    p_entity_type: type,
    p_application_id: applicationId,
    p_approve: approve,
    p_note: note?.trim() || null,
  } as never);
  return { status: (data as { status?: string } | null)?.status ?? null, error };
}

/**
 * Inviter : une personne (p_user_id) ou un lien à usage unique. Le jeton n'est rendu qu'une fois ; la base n'en
 * garde que le condensé.
 */
export async function createInvitation(type: JoinEntityType, id: string, userId?: string | null) {
  const { data, error } = await supabase.rpc("create_entity_invitation" as never, {
    p_entity_type: type,
    p_entity_id: id,
    p_user_id: userId ?? null,
  } as never);
  const row = (data ?? {}) as { id?: string; token?: string; expires_at?: string };
  return { id: row.id ?? null, token: row.token ?? null, expiresAt: row.expires_at ?? null, error };
}
