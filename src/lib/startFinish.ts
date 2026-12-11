import type { SupabaseClient } from "@supabase/supabase-js";

/** Le nom affiché : prénom puis nom, sans espaces en trop. */
export function fullName(first: string, last: string): string {
  return [first, last].map((s) => s.trim().replace(/\s+/g, " ")).filter(Boolean).join(" ");
}

export interface CompleteSignup {
  userId: string;
  wasOnboarded: boolean;
  name: string | null;
  persona_type: "IMPACT" | "CREATIVE" | "HYBRID";
  role: "GAMECHANGER" | "ECOSYSTEM_BUILDER";
  persona_source: string;
  territoryId: string | null;
  language: string;
}

/**
 * Fin d'un parcours commencé avant le compte : le nom s'il vient d'être donné, l'inscription tenue pour faite (rien
 * d'autre à demander, la suite est dans « Mes parcours »), le territoire, l'e-mail de bienvenue la première fois.
 */
export async function completeSignup(client: SupabaseClient, o: CompleteSignup): Promise<void> {
  const update: Record<string, unknown> = {};
  if (o.name) update.name = o.name;
  if (!o.wasOnboarded) {
    Object.assign(update, {
      has_completed_onboarding: true, onboarding_skipped: false,
      persona_type: o.persona_type, persona_source: o.persona_source, role: o.role,
    });
  }
  if (Object.keys(update).length) {
    const { error } = await client.from("profiles").update(update as never).eq("user_id", o.userId);
    if (error) throw error;
  }
  if (o.territoryId) {
    await client.from("user_territories").upsert(
      [{ user_id: o.userId, territory_id: o.territoryId }] as never,
      { onConflict: "user_id,territory_id", ignoreDuplicates: true },
    );
  }
  if (!o.wasOnboarded) {
    // L'alerte « nouvel inscrit » est écrite par la base à la création du profil (alert_admins_new_user).
    client.functions.invoke("send-welcome-email", { body: { userId: o.userId, lang: o.language } });
  }
  try {
    localStorage.removeItem("guestOnboardingContext");
    sessionStorage.removeItem("guestOnboardingContext");
  } catch { /* stockage indisponible */ }
}
