import { supabase } from "@/integrations/supabase/client";

/** Une notification telle que les écrans la préparent (colonnes de `notifications`). */
export type NotificationDraft = {
  user_id: string;
  type: string;
  title: string;
  body?: string | null;
  related_entity_type?: string | null;
  related_entity_id?: string | null;
  deep_link_url?: string | null;
  /** Objet JSON (par ex. `{ i18n }` de notifColumns). */
  data?: unknown;
};

export type SendNotificationsResult = { inserted: number; refused: number };

const BATCH = 500;

/**
 * Seul chemin d'écriture des notifications depuis le navigateur.
 *
 * L'insertion directe dans `notifications` est fermée : la RPC `send_notifications`
 * vérifie le type, le lien (chemin interne), les plafonds et le lien entre
 * l'expéditeur et chaque destinataire, et enregistre l'expéditeur. Un destinataire
 * refusé est ignoré (compté dans `refused`) ; une forme invalide fait échouer l'appel.
 * Ne lève jamais : une notification manquée ne doit pas casser l'action qui l'a causée.
 */
export async function sendNotifications(
  drafts: NotificationDraft | NotificationDraft[],
): Promise<SendNotificationsResult> {
  const rows = (Array.isArray(drafts) ? drafts : [drafts]).filter((r) => r?.user_id);
  const total: SendNotificationsResult = { inserted: 0, refused: 0 };
  for (let i = 0; i < rows.length; i += BATCH) {
    const batch = rows.slice(i, i + BATCH).map((r) => ({
      user_id: r.user_id,
      type: r.type,
      title: r.title,
      body: r.body ?? null,
      related_entity_type: r.related_entity_type ?? null,
      related_entity_id: r.related_entity_id ?? null,
      deep_link_url: r.deep_link_url ?? null,
      data: r.data ?? null,
    }));
    try {
      const { data, error } = await supabase.rpc("send_notifications" as any, { p_notifications: batch });
      if (error) {
        console.error("[sendNotifications]", error.message);
        continue;
      }
      const res = data as SendNotificationsResult | null;
      total.inserted += res?.inserted ?? 0;
      total.refused += res?.refused ?? 0;
    } catch (err) {
      console.error("[sendNotifications]", err);
    }
  }
  return total;
}
