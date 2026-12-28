import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { HOME_FIRST_WIDGETS, HOME_STEP_CHECK_MS, nextWidgetReady } from "@/lib/homeLoading";

/**
 * Combien de widgets de l'accueil sont montés : les premiers tout de suite, puis un de plus chaque fois que la file
 * des requêtes redescend (ou après HOME_STEP_MAX_MS). Rien ne démonte un widget déjà monté.
 *
 * La file est lue au moment de décider (queryClient.isFetching()), après HOME_STEP_CHECK_MS : le crochet useIsFetching de React Query rend la
 * valeur du rendu précédent, et le widget qui vient de monter n'avait pas encore lancé ses requêtes. La première
 * version montait ainsi tous les widgets dans la même seconde (mesure en production du 28/12).
 */
export function useStaggeredCount(total: number, ready: boolean): number {
  const qc = useQueryClient();
  const [count, setCount] = useState(HOME_FIRST_WIDGETS);
  const since = useRef(Date.now());
  const [ticks, tick] = useState(0);

  useEffect(() => {
    if (!ready) { since.current = Date.now(); return; }
    if (count >= total) return;
    const timer = setTimeout(() => {
      if (nextWidgetReady(qc.isFetching(), Date.now() - since.current)) {
        since.current = Date.now();
        setCount((c) => c + 1);
      } else tick((n) => n + 1);
    }, HOME_STEP_CHECK_MS);
    return () => clearTimeout(timer);
  }, [qc, ready, count, total, ticks]);

  return ready ? Math.min(count, total) : 0;
}
