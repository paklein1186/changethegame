import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { callFunction } from "@/lib/callFunction";

/**
 * Retour de Stripe (?adhesion=ok&session_id=…) : confirme le paiement une seule fois auprès de guild-euro-confirm,
 * sans attendre le webhook, puis nettoie l'adresse.
 */
export function useConfirmGuildPayment(guildId: string | undefined, onConfirmed: () => void) {
  const { t } = useTranslation();
  const { session } = useAuth();
  const { toast } = useToast();
  const done = useRef(false);
  const callback = useRef(onConfirmed);
  callback.current = onConfirmed;

  useEffect(() => {
    if (done.current || !session || !guildId) return;
    const params = new URLSearchParams(window.location.search);
    const outcome = params.get("adhesion");
    const sessionId = params.get("session_id");
    if (outcome !== "annulee" && !(outcome === "ok" && sessionId)) return;
    done.current = true;
    params.delete("session_id");
    params.delete("adhesion");
    const rest = params.toString();
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${rest ? `?${rest}` : ""}`);
    if (outcome === "annulee") {
      toast({ title: t("membershipPayment.cancelled"), description: t("membershipPayment.cancelledHint") });
      return;
    }
    (async () => {
      const { data, error } = await callFunction<{ pending?: boolean }>("guild-euro-confirm", { guild_id: guildId, session_id: sessionId });
      if (error) toast({ title: t("membershipPayment.unconfirmed"), description: t("membershipPayment.unconfirmedHint"), variant: "destructive" });
      else if (data.pending) toast({ title: t("membershipPayment.processing"), description: t("membershipPayment.processingHint") });
      else {
        toast({ title: t("membershipPayment.confirmed"), description: t("membershipPayment.confirmedHint") });
        callback.current();
      }
    })();
  }, [session, guildId, toast, t]);
}
