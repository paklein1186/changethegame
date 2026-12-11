import { supabase } from "@/integrations/supabase/client";

/** Alertes que les membres envoient aux admins de la plateforme. Le nouvel inscrit est écrit par la base. */
export type PlatformAlertType = "SYSTEM_ABUSE_REPORT" | "SYSTEM_BUG_REPORT" | "excerpt_report" | "distribution_concern";

/**
 * Prévient les admins de la plateforme (les superadmins seulement pour une répartition contestée). La base choisit
 * les destinataires et respecte leurs préférences (`notify_platform_admins`) : un membre ne peut pas lire
 * `user_roles`, et l'ancienne recherche côté écran ne trouvait personne, donc aucune alerte ne partait.
 */
export async function notifyPlatformAdmins(params: {
  type: PlatformAlertType;
  title: string;
  body?: string | null;
  deepLinkUrl?: string | null;
  relatedEntityType?: string | null;
  relatedEntityId?: string | null;
}) {
  try {
    const { error } = await supabase.rpc("notify_platform_admins", {
      p_type: params.type,
      p_title: params.title,
      p_body: params.body ?? null,
      p_link: params.deepLinkUrl ?? null,
      p_rel_type: params.relatedEntityType ?? null,
      p_rel_id: params.relatedEntityId ?? null,
    });
    if (error) throw error;
  } catch (err) {
    console.error("[notifyPlatformAdmins]", err);
  }
}
