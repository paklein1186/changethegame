import { supabase } from "@/integrations/supabase/client";

/**
 * Prévient les abonnés (et, sauf `followersOnly`, les membres) d'une entité.
 *
 * Passe uniquement par la fonction `notify-fan-out`, qui vérifie que l'appelant
 * peut parler au nom de l'entité (admin, auteur de l'objet annoncé, ou lui-même).
 * Il n'y a plus de repli côté client : il insérait les notifications directement
 * et contournait ce contrôle. Si la fonction refuse ou échoue, personne n'est prévenu.
 */
export async function notifyEntityFollowersAndMembers({
  entityType, entityId, entityName, actorUserId, notifType, title, body, deepLinkUrl,
  followersOnly = false,
}: {
  entityType: string;
  entityId: string;
  entityName: string;
  actorUserId: string;
  notifType: string;
  title: string;
  body: string;
  deepLinkUrl: string;
  followersOnly?: boolean;
}) {
  try {
    const { data, error } = await supabase.functions.invoke("notify-fan-out", {
      body: {
        entityType,
        entityId,
        entityName,
        actorUserId,
        notifType,
        title,
        notifBody: body,
        deepLinkUrl,
        followersOnly,
      },
    });

    if (error) {
      console.error("[notifyEntityFollowersAndMembers] notify-fan-out refused or failed:", error);
    } else if (data?.skipped) {
      console.info("[notifyEntityFollowersAndMembers] Skipped:", data.reason);
    }
  } catch (err) {
    console.error("[notifyEntityFollowersAndMembers] Error:", err);
  }
}
