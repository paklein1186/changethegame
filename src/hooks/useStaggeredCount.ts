import { useEffect, useRef, useState } from "react";
import { useIsFetching } from "@tanstack/react-query";
import { HOME_FIRST_WIDGETS, HOME_STEP_MAX_MS, nextWidgetReady } from "@/lib/homeLoading";

/**
 * Combien de widgets de l'accueil sont montés : les premiers tout de suite, puis un de plus chaque fois que la file
 * des requêtes redescend (ou après HOME_STEP_MAX_MS). Rien ne démonte un widget déjà monté.
 */
export function useStaggeredCount(total: number, ready: boolean): number {
  const fetching = useIsFetching();
  const [count, setCount] = useState(HOME_FIRST_WIDGETS);
  const since = useRef(Date.now());
  const [ticks, tick] = useState(0);

  useEffect(() => {
    if (!ready || count >= total) return;
    const waited = Date.now() - since.current;
    if (nextWidgetReady(fetching, waited)) {
      since.current = Date.now();
      setCount((c) => c + 1);
      return;
    }
    // Rien ne change dans la file : on revient voir à l'échéance.
    const timer = setTimeout(() => tick((n) => n + 1), Math.max(50, HOME_STEP_MAX_MS - waited));
    return () => clearTimeout(timer);
  }, [ready, count, total, fetching, ticks]);

  // Tant que l'arrangement n'est pas connu, le délai ne court pas.
  useEffect(() => { if (!ready) since.current = Date.now(); }, [ready]);
  return ready ? Math.min(count, total) : 0;
}
