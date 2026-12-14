import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { sortPending, type PendingAction } from "@/lib/pendingActions";

/** « À traiter » (home_pending_actions), partagé par la home et les pistes de Pi : même clé, même cache. */
export function usePendingActions(userId: string | undefined) {
  return useQuery({
    queryKey: ["home-pending-actions", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("home_pending_actions");
      if (error) throw error;
      return sortPending((data ?? []) as PendingAction[]);
    },
    // Revenir sur la home après avoir répondu doit retirer la ligne aussitôt.
    refetchOnMount: "always",
    staleTime: 60_000,
  });
}
