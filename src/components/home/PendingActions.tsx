import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ChevronRight, Inbox } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { pendingHref, sortPending, type PendingAction } from "@/lib/pendingActions";

/**
 * « À traiter » : les demandes qui attendent une réponse de la personne, chacune menant à l'écran où elle répond.
 * Caché quand il n'y a rien. Une seule requête (`home_pending_actions`), lue avec les droits de la personne.
 */
export function PendingActions({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const { data = [] } = useQuery({
    queryKey: ["home-pending-actions", userId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("home_pending_actions");
      if (error) throw error;
      return sortPending((data ?? []) as PendingAction[]);
    },
    // Revenir sur la home après avoir répondu doit retirer la ligne aussitôt.
    refetchOnMount: "always",
    staleTime: 60_000,
  });

  if (!data.length) return null;

  return (
    <section className="rounded-2xl border border-border bg-card" aria-labelledby="home-pending-title">
      <h2 id="home-pending-title" className="flex items-center gap-2 px-4 pt-4 pb-2 text-base font-semibold text-foreground">
        <Inbox className="h-4 w-4 text-primary" />
        {t("homePending.title")}
      </h2>
      <ul className="divide-y divide-border">
        {data.map((a) => (
          <li key={`${a.kind}:${a.context_id}`}>
            <Link to={pendingHref(a)} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50 transition-colors">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-foreground">{t(`homePending.kinds.${a.kind}`, { count: a.total })}</span>
                {a.context_name && <span className="block truncate text-xs text-muted-foreground">{a.context_name}</span>}
              </span>
              <span className="shrink-0 text-xs font-medium text-primary">{t(`homePending.actions.${a.kind}`)}</span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </Link>
            {a.kind === "integration_draft" && (
              <Link to="/integrer#mes-dossiers" className="block px-4 pb-3 -mt-1 text-xs text-primary underline-offset-2 hover:underline">
                {t("homePending.allDrafts")}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
