import { supabase } from "@/integrations/supabase/client";
import { mergeFeatures } from "@/lib/guildSettingsSections";

/**
 * Enregistre quelques clés de `features_config` d'une guilde. Relit la valeur enregistrée juste avant : deux pages
 * (Outils, Qui peut…) écrivent dans la même colonne, et aucune ne doit effacer ce que l'autre vient d'enregistrer.
 */
export async function patchGuildFeatures(guildId: string, patch: Record<string, unknown>): Promise<{ error: { message: string } | null }> {
  const { data, error } = await supabase.from("guilds").select("features_config").eq("id", guildId).single();
  if (error) return { error };
  const { error: updateError } = await supabase.from("guilds")
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .update({ features_config: mergeFeatures(data?.features_config, patch) as any }).eq("id", guildId);
  return { error: updateError };
}
