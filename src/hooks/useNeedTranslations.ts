import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { NeedI18n } from "@/lib/needText";

const db = supabase as any;

/**
 * Traductions de besoins lus par une fonction qui ne les renvoie pas (explore_open_needs, my_need_suggestions) :
 * une lecture de plus, avec les droits de la personne, pour les seuls identifiants affichés. Colonnes absentes (migration
 * pas encore appliquée) : rien, l'original s'affiche.
 */
export function useNeedTranslations(table: "quest_needs" | "need_suggestions", ids: string[]) {
  const [a, b] = table === "quest_needs" ? ["title_i18n", "description_i18n"] : ["label_i18n", "reason_i18n"];
  const sorted = [...new Set(ids)].sort();
  const { data = {} } = useQuery({
    queryKey: ["need-translations", table, sorted],
    enabled: sorted.length > 0,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const out: Record<string, { title: NeedI18n; text: NeedI18n }> = {};
      for (let i = 0; i < sorted.length; i += 100) {
        const { data: rows, error } = await db.from(table).select(`id, ${a}, ${b}`).in("id", sorted.slice(i, i + 100));
        if (error) return out;
        for (const r of rows ?? []) out[r.id] = { title: r[a], text: r[b] };
      }
      return out;
    },
  });
  return data as Record<string, { title: NeedI18n; text: NeedI18n }>;
}
