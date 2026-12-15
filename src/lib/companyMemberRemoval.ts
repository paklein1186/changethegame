import { supabase } from "@/integrations/supabase/client";

/**
 * Retirer un membre d'une organisation (20270119190000_company_member_removal.sql) : les admins de l'organisation le
 * peuvent, sauf pour la personne de contact et pour un propriétaire (seul un autre propriétaire le retire, jamais le
 * dernier). La base refuse en silence ce que la règle d'accès n'autorise pas : on vérifie donc la ligne retournée.
 */
export type CompanyMemberRemoval =
  | { ok: true }
  | { ok: false; reason: "contact_person" | "owner_only" | "last_owner" | "not_allowed" | "failed" };

const GUARD_REASONS = ["contact_person", "owner_only", "last_owner"] as const;

/** Lit la réponse de la suppression : une ligne effacée, un refus de la garde, ou rien. */
export function readCompanyMemberRemoval(
  rows: unknown[] | null | undefined,
  error: { message?: string | null } | null | undefined,
): CompanyMemberRemoval {
  if (error) {
    const reason = GUARD_REASONS.find((r) => r === error.message);
    return { ok: false, reason: reason ?? "failed" };
  }
  return (rows?.length ?? 0) > 0 ? { ok: true } : { ok: false, reason: "not_allowed" };
}

export async function removeCompanyMember(memberId: string): Promise<CompanyMemberRemoval> {
  const { data, error } = await supabase.from("company_members").delete().eq("id", memberId).select("id");
  return readCompanyMemberRemoval(data, error);
}

/** Clé de traduction du message d'échec (uiCompanySettings.*). */
export function removalErrorKey(reason: Exclude<CompanyMemberRemoval, { ok: true }>["reason"]): string {
  switch (reason) {
    case "contact_person": return "uiCompanySettings.cannotRemoveContactPerson";
    case "owner_only": return "uiCompanySettings.onlyAnOwnerRemovesAnOwner";
    case "last_owner": return "uiCompanySettings.cannotRemoveTheLastOwner";
    case "not_allowed": return "uiCompanySettings.notAllowedToRemoveMember";
    default: return "uiCompanySettings.failedToRemoveMember";
  }
}
