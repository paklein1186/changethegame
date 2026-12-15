/**
 * Suppression d'un compte (décisions de PA du 2026-12-15) : ce qui l'empêche, lu par `account_deletion_blockers()`
 * (une personne ne lit que les siens), et la demande, envoyée à la fonction edge `delete-my-account`, qui relit
 * les blocages, efface et anonymise, puis efface le compte de connexion. Ici seulement le lien de chaque blocage
 * et l'appel ; les règles vivent dans la base (20270119120000_account_deletion.sql).
 */
import { supabase } from "@/integrations/supabase/client";
import { callFunction } from "@/lib/callFunction";
import { CONTACT_EMAIL, contactMailto } from "@/lib/contactMail";

export const BLOCKER_KINDS = [
  "sole_guild_admin",
  "sole_company_admin",
  "sole_quest_lead",
  "guild_membership",
  "seat_order",
  "platform_subscription",
  "upcoming_booking",
  "last_superadmin",
  "shareholder",
] as const;
export type BlockerKind = (typeof BLOCKER_KINDS)[number];

export interface AccountDeletionBlocker {
  kind: BlockerKind | string;
  entity_type: string | null;
  entity_id: string | null;
  label: string | null;
}

/** L'écran où régler ce blocage (une adresse de l'application), ou null s'il n'y en a pas. */
export function blockerHref(b: AccountDeletionBlocker): string | null {
  const id = b.entity_id;
  switch (b.kind) {
    case "sole_guild_admin":
      return id ? `/guilds/${id}/settings?tab=members` : null;
    case "sole_company_admin":
      return id ? `/companies/${id}/settings?tab=members` : null;
    case "sole_quest_lead":
      return id ? `/quests/${id}/settings?tab=register` : null;
    case "guild_membership":
    case "seat_order":
      return id ? `/rejoindre/${id}` : null;
    case "platform_subscription":
      return "/work?tab=wallet";
    case "upcoming_booking":
      return id ? `/bookings/${id}` : null;
    case "last_superadmin":
      return "/admin/community/users?tab=roles";
    default:
      return null;
  }
}

/** Un·e sociétaire écrit à la coopérative : sortir de la coopérative suit les statuts. */
export function shareholderMailto(subject: string, body: string): string {
  return contactMailto(subject, body, CONTACT_EMAIL);
}

/** Un blocage connu de l'écran ; un blocage inconnu (base plus récente que l'écran) s'affiche avec un texte générique. */
export function isKnownBlocker(kind: string): kind is BlockerKind {
  return (BLOCKER_KINDS as readonly string[]).includes(kind);
}

export async function fetchAccountDeletionBlockers(): Promise<AccountDeletionBlocker[]> {
  // La fonction est plus récente que les types générés.
  const rpc = supabase.rpc as unknown as (fn: string) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
  const { data, error } = await rpc("account_deletion_blockers");
  if (error) throw new Error(error.message);
  return Array.isArray(data) ? (data as AccountDeletionBlocker[]) : [];
}

export type AccountDeletionOutcome =
  | { ok: true; blockers?: undefined; code?: undefined; message?: undefined }
  | { ok: false; blockers: AccountDeletionBlocker[]; code: string | null; message: string | null };

/** Demande la suppression ; la confirmation tapée (DELETE) est revérifiée par le serveur. */
export async function requestAccountDeletion(): Promise<AccountDeletionOutcome> {
  const result = await callFunction<{ success: boolean }>("delete-my-account", { confirm: "DELETE" });
  if (!result.error) return { ok: true };
  const raw = (result.error.body as { blockers?: unknown } | null)?.blockers;
  return {
    ok: false,
    blockers: Array.isArray(raw) ? (raw as AccountDeletionBlocker[]) : [],
    code: result.error.code,
    message: result.error.message,
  };
}
