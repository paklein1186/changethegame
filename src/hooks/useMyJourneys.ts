import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { sortJourneys, type Journey } from "@/lib/journeys";

/** « Mes parcours » (my_journeys()), partagé par la home et Pi : même clé, même cache. */
export function useMyJourneys(userId: string | undefined) {
  return useQuery({
    queryKey: ["my-journeys", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("my_journeys");
      if (error) throw error;
      return sortJourneys((data ?? []) as unknown as Journey[]);
    },
    refetchOnMount: "always",
    staleTime: 60_000,
  });
}
