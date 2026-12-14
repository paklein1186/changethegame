import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { PiNews as PiNewsData } from "@/lib/piNews";

export const PI_NEWS_KEY = (userId: string | undefined) => ["pi-news", userId] as const;

/** pi_news() : une requête, rafraîchie toutes les cinq minutes (la pastille du bouton de Pi la partage). */
export function usePiNews(userId: string | undefined) {
  return useQuery({
    queryKey: PI_NEWS_KEY(userId),
    enabled: !!userId,
    refetchInterval: 5 * 60_000,
    staleTime: 2 * 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("pi_news");
      if (error) throw error;
      return (data ?? null) as PiNewsData | null;
    },
  });
}

