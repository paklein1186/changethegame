import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { needOfferHref } from "@/lib/needResponse";

/**
 * « Je peux aider » sur une correspondance du moteur. Un besoin écrit ouvre le formulaire de réponse (la fiche d'apport
 * que les responsables de la quête voient et traitent, PA 2026-12-15) ; un besoin supposé n'a pas de fiche : on garde
 * le retour personnel sur la correspondance (`fallback`), qui prévient l'équipe de la quête.
 */
export function useOfferHelp(fallback: (matchId: string) => void) {
  const navigate = useNavigate();
  return async (matchId: string, needKind: string | null | undefined) => {
    if (needKind !== "implied") {
      const { data, error } = await (supabase as any).rpc("opportunity_quest_need", { p_match_id: matchId });
      if (!error && typeof data === "string" && data) {
        navigate(needOfferHref(data));
        return;
      }
    }
    fallback(matchId);
  };
}
