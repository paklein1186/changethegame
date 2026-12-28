import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { sanitizeWidgets, type HomeWidget } from "@/lib/homeWidgets";

const db = supabase as any;

/**
 * L'arrangement des widgets de l'accueil, gardé sur le compte (`user_home_widgets`, une ligne lue et écrite par la
 * personne seule). null : rien d'enregistré (ou table pas encore créée), l'ordre selon le profil s'applique.
 */
export function useHomeWidgets(userId: string | undefined) {
  const qc = useQueryClient();
  const key = ["home-widgets", userId];
  const query = useQuery({
    queryKey: key,
    enabled: !!userId,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await db.from("user_home_widgets").select("widgets").eq("user_id", userId).maybeSingle();
      if (error || !data) return null;
      return sanitizeWidgets(data.widgets);
    },
  });
  const save = async (widgets: HomeWidget[] | null) => {
    if (!userId) return;
    const write = widgets === null
      ? db.from("user_home_widgets").delete().eq("user_id", userId).select("user_id")
      : db.from("user_home_widgets").upsert({ user_id: userId, widgets, updated_at: new Date().toISOString() }).select("user_id");
    const { data, error } = await write;
    if (error || (widgets !== null && !data?.length)) throw error ?? new Error("home_widgets_not_saved");
    qc.setQueryData(key, widgets);
  };
  return { saved: query.data ?? null, isLoading: query.isLoading, save };
}
