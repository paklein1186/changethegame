import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PI_NEWS_DELAY_MS } from "@/lib/homeLoading";
import { supabase } from "@/integrations/supabase/client";
import type { PiNews as PiNewsData } from "@/lib/piNews";

export const PI_NEWS_KEY = (userId: string | undefined) => ["pi-news", userId] as const;

/**
 * pi_news() : une requête, rafraîchie toutes les cinq minutes (la pastille du bouton de Pi la partage). Elle part
 * quelques secondes après l'ouverture de la page, pour ne pas faire attendre ce que la page montre (mesure du 28/12 :
 * 16 s au milieu des requêtes de l'accueil). Une fois chargée, elle reste en cache d'une page à l'autre.
 */
export function usePiNews(userId: string | undefined) {
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), PI_NEWS_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  return useQuery({
    queryKey: PI_NEWS_KEY(userId),
    enabled: !!userId && waited,
    refetchInterval: 5 * 60_000,
    staleTime: 2 * 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("pi_news");
      if (error) throw error;
      return (data ?? null) as PiNewsData | null;
    },
  });
}

