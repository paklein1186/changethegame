import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { HandHelping } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { needAnchor } from "@/lib/territoryNeeds";
import { sortOpenNeeds, type OpenNeedSummary } from "@/lib/needTasks";

/**
 * Haut de « Travail » (PA, 28/12) : les besoins ouverts de la quête, ceux qui attendent une réponse d'abord. Chacun
 * mène à son besoin dans « À propos », où l'on répond, rattache ou décide. Les réponses en attente ne se comptent
 * que pour qui les lit (les responsables, par les règles de quest_proposals).
 */
export function QuestOpenNeedsSummary({ questId }: { questId: string }) {
  const { t } = useTranslation();
  const { data: needs = [] } = useQuery({
    queryKey: ["quest-open-needs-summary", questId],
    staleTime: 60_000,
    queryFn: async (): Promise<OpenNeedSummary[]> => {
      const [{ data: open }, { data: pending }, { data: handlers }] = await Promise.all([
        supabase.from("quest_needs").select("id, title, category").eq("quest_id", questId).eq("status", "OPEN").limit(50),
        supabase.from("quest_proposals").select("need_id").eq("quest_id", questId).eq("status", "PENDING").not("need_id", "is", null),
        (supabase as any).from("quest_need_handlers").select("need_id").eq("quest_id", questId).eq("status", "accepted"),
      ]);
      const count = new Map<string, number>();
      for (const p of (pending ?? []) as { need_id: string }[]) count.set(p.need_id, (count.get(p.need_id) ?? 0) + 1);
      const handled = new Set(((handlers ?? []) as { need_id: string }[]).map((h) => h.need_id));
      return sortOpenNeeds(((open ?? []) as { id: string; title: string; category: string | null }[]).map((n) => ({
        id: n.id, title: n.title, category: n.category, pending: count.get(n.id) ?? 0, handled: handled.has(n.id),
      })));
    },
  });
  if (!needs.length) return null;
  return (
    <section className="rounded-xl border border-border bg-card p-4 space-y-2">
      <h3 className="flex items-center gap-2 font-display font-semibold">
        <HandHelping className="h-5 w-5 text-primary" />{t("needTasks.openNeeds", { count: needs.length })}
      </h3>
      <p className="text-xs text-muted-foreground">{t("needTasks.openNeedsHint")}</p>
      <ul className="flex flex-wrap gap-2">
        {needs.slice(0, 12).map((n) => (
          <li key={n.id}>
            <Link to={`/quests/${questId}?tab=explore#${needAnchor(n.id)}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-sm hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className="max-w-[16rem] truncate">{n.title}</span>
              {n.pending > 0 && <Badge className="h-5 px-1.5 text-[11px]">{t("needTasks.pending", { count: n.pending })}</Badge>}
              {n.handled && <Badge variant="secondary" className="h-5 px-1.5 text-[11px]">{t("needTasks.handled")}</Badge>}
            </Link>
          </li>
        ))}
        {needs.length > 12 && <li className="self-center text-xs text-muted-foreground">{t("needTasks.more", { count: needs.length - 12 })}</li>}
      </ul>
    </section>
  );
}
