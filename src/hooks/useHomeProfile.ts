import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { HomeProfile } from "@/lib/homeLayout";

/** Ce que la personne porte (`my_home_profile()`), pour ordonner l'accueil. Sans réponse, l'ordre de base s'applique. */
export function useHomeProfile(userId: string | undefined) {
  return useQuery({
    queryKey: ["my-home-profile", userId],
    enabled: !!userId,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("my_home_profile");
      if (error) return null;
      return ((data ?? [])[0] ?? null) as HomeProfile | null;
    },
  });
}
