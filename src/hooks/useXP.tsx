import { useCallback } from "react";

/**
 * @deprecated L'XP ne s'accorde plus depuis le navigateur (claim_xp_reward, useXpCredits().claimReward).
 * Ne reste que la correction manuelle des administrateurs.
 */
export function useXP() {
  const setXpManual = useCallback(async (_userId: string, _xp: number, _ci: number) => {
    // Kept for admin; direct DB update via admin tools
    const { supabase } = await import("@/integrations/supabase/client");
    await supabase
      .from("profiles")
      .update({ xp: _xp, contribution_index: _ci })
      .eq("user_id", _userId);
  }, []);

  return { setXpManual };
}
