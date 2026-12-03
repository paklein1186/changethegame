import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { AffiliationCategory } from "@/lib/guildBadges";

const db = supabase as any; // table de l'étape 8, absente des types générés

export const affiliationCategoriesKey = (guildId: string | undefined) => ["affiliation-categories", guildId] as const;

/** Catégories des badges d'appartenance d'une guilde, dans leur ordre. Lecture publique. */
export function useAffiliationCategories(guildId: string | undefined) {
  return useQuery({
    queryKey: affiliationCategoriesKey(guildId),
    enabled: !!guildId,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<(AffiliationCategory & { id: string })[]> => {
      const { data, error } = await db.from("guild_affiliation_categories").select("id, name, color, natures, sort_order")
        .eq("guild_id", guildId).order("sort_order");
      if (error) throw error;
      return data ?? [];
    },
  });
}
