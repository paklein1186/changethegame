import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface MethodologyQuest {
  id: string;
  title: string;
  description: string | null;
  cover_image_url: string | null;
  status: string;
  guild_id: string | null;
  guild_name: string | null;
  access_mode: "public" | "members";
  created_at: string;
}

/**
 * Quêtes « Méthodologie » publiques ou réservées aux membres, pour l'onglet Formations.
 * La base choisit lesquelles (accès effectif, règles de lecture des quêtes) : `methodology_quests`.
 */
export function useMethodologyQuests() {
  return useQuery({
    queryKey: ["methodology-quests"],
    staleTime: 60_000,
    retry: false,
    queryFn: async (): Promise<MethodologyQuest[]> => {
      const { data, error } = await supabase.rpc("methodology_quests" as any, { p_limit: 60 });
      if (error) throw error;
      return (data ?? []) as MethodologyQuest[];
    },
  });
}
