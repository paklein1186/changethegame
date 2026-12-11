import { supabase } from "@/integrations/supabase/client";

/**
 * Appelle une RPC de notification prouvée (notify_*) : la base relit l'action, vérifie
 * l'appelant, choisit les destinataires et écrit les textes. Rend le nombre de notifications
 * écrites. Ne lève jamais : une notification manquée ne doit pas casser l'action qui l'a causée.
 */
export async function announce(fn: string, args: Record<string, string>): Promise<number> {
  try {
    const { data, error } = await supabase.rpc(fn as any, args);
    if (error) {
      console.warn(`[${fn}] Notification not sent`, error.message);
      return 0;
    }
    return (data as { inserted?: number } | null)?.inserted ?? 0;
  } catch (err) {
    console.warn(`[${fn}] Notification not sent`, err);
    return 0;
  }
}
