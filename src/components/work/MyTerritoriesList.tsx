import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { MapPin, Settings } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { territoryName } from "@/lib/territoryName";
import { coverPhotos } from "@/lib/coverCredit";

/**
 * Les territoires que la personne tient (steward) ou a créés, dans Mon espace › Structures (audit UX du 28/12) : un
 * steward n'avait aucun « mes territoires » et passait par Explorer › Territoires › recherche pour les administrer.
 */
export function MyTerritoriesList({ userId }: { userId: string }) {
  const { t, i18n } = useTranslation();
  const { data: territories = [] } = useQuery({
    queryKey: ["my-territories", userId],
    staleTime: 60_000,
    queryFn: async () => {
      const [edges, created] = await Promise.all([
        supabase.from("trust_edges").select("to_node_id").eq("from_node_type", "profile" as any).eq("from_node_id", userId)
          .eq("to_node_type", "territory" as any).eq("edge_type", "stewardship" as any).eq("status", "active" as any),
        supabase.from("territories").select("id").eq("created_by_user_id", userId).eq("is_deleted", false),
      ]);
      const stewarded = new Set(((edges.data ?? []) as any[]).map((e) => e.to_node_id as string));
      const ids = [...new Set([...stewarded, ...((created.data ?? []) as any[]).map((c) => c.id as string)])];
      if (ids.length === 0) return [];
      const { data } = await supabase.from("territories").select("id, name, name_i18n, level, stats").in("id", ids).eq("is_deleted", false);
      return ((data ?? []) as any[]).map((tr) => ({ ...tr, steward: stewarded.has(tr.id) }));
    },
  });
  if (territories.length === 0) return null;

  return (
    <section aria-labelledby="my-territories" className="mt-6 space-y-3">
      <h3 id="my-territories" className="font-display font-semibold flex items-center gap-2"><MapPin className="h-4 w-4 text-primary" />{t("work.myTerritories")}</h3>
      <div className="grid gap-3 md:grid-cols-2">
        {territories.map((tr: any) => {
          const name = territoryName(tr, i18n.language);
          const cover = coverPhotos(tr.stats)[0]?.url ?? null;
          return (
            <div key={tr.id} className="flex gap-3 rounded-xl border border-border bg-card p-4">
              {cover
                ? <img src={cover} alt="" className="h-14 w-14 shrink-0 rounded-lg object-cover" loading="lazy" />
                : <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><MapPin className="h-5 w-5" /></span>}
              <div className="min-w-0 flex-1">
                <Link to={`/territories/${tr.id}`} className="font-display font-semibold hover:text-primary truncate block">{name}</Link>
                <p className="text-xs text-muted-foreground">{tr.steward ? t("work.territorySteward") : t("work.territoryCreator")}</p>
                <Link to={`/territories/${tr.id}?tab=admin`} className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                  <Settings className="h-3.5 w-3.5" />{t("work.territoryAdmin")}
                </Link>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
