import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ArrowRight, Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { capabilityLabel } from "@/lib/capabilityText";
import { pickHelpOnMyQuests } from "@/lib/questOpportunityPreview";
import { fetchOpportunities, helperUrl, opportunitiesQueryKey } from "@/components/opportunities/OpportunitiesPanel";
import { QUEST_OPPORTUNITIES_ANCHOR } from "@/components/opportunities/QuestOpportunitiesPreview";

/**
 * Sous « Pour moi » : qui pourrait aider sur les quêtes de la personne. Mêmes requêtes et mêmes caches que « Pour moi »
 * (get_opportunities « me ») et que l'accueil (my_active_quests) : rien de plus n'est demandé à la base.
 */
export function HelpOnMyQuests({ userId }: { userId: string }) {
  const { t, i18n } = useTranslation();
  const { data: matches = [] } = useQuery({
    queryKey: opportunitiesQueryKey(userId, null, "me"),
    queryFn: () => fetchOpportunities("me", null),
    staleTime: 60_000,
  });
  const { data: myQuests = [] } = useQuery({
    queryKey: ["my-active-quests", userId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("my_active_quests");
      if (error) throw error;
      return (data ?? []) as { quest_id: string; title: string | null }[];
    },
    staleTime: 60_000,
  });
  const { quests, withLeads } = useMemo(() => pickHelpOnMyQuests(matches as any[], myQuests), [matches, myQuests]);
  if (!quests.length) return null;

  return (
    <section aria-labelledby="help-on-my-quests" className="space-y-3 border-t border-border pt-6">
      <div className="space-y-1">
        <h2 id="help-on-my-quests" className="flex items-center gap-2 font-display text-base font-semibold">
          <Sparkles className="h-4 w-4 text-primary" />{t("needsExplore.onMyQuests.title")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("needsExplore.onMyQuests.intro", { count: withLeads })}</p>
      </div>
      <ul className="grid gap-3 md:grid-cols-2">
        {quests.map((q) => (
          <li key={q.questId} className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
            <h3 className="font-semibold leading-snug text-balance">
              <Link to={`/quests/${q.questId}`} className="hover:text-primary">{q.title}</Link>
            </h3>
            <ul className="divide-y divide-border/60">
              {q.shown.map((o: any) => {
                const skill = o.capability_label_i18n
                  ? capabilityLabel({ label: o.capability_label, label_i18n: o.capability_label_i18n }, i18n.language)
                  : o.capability_label;
                return (
                  <li key={o.match_id} className="flex min-w-0 items-start gap-2 py-2">
                    <Avatar className="h-6 w-6 shrink-0">
                      <AvatarImage src={o.helper_avatar ?? undefined} />
                      <AvatarFallback className="text-[11px]">{(o.helper_name ?? "?").slice(0, 1)}</AvatarFallback>
                    </Avatar>
                    <p className="min-w-0 text-sm leading-snug">
                      <Link to={helperUrl(o)} className="font-medium text-foreground hover:text-primary">{o.helper_name ?? "?"}</Link>{" "}
                      <span className="text-muted-foreground">{t("questOpportunityPreview.couldBring", { what: skill })}</span>
                      <span className="block text-xs text-muted-foreground">{t("needsExplore.onMyQuests.forNeed", { need: o.need_label })}</span>
                    </p>
                  </li>
                );
              })}
            </ul>
            <Link to={`/quests/${q.questId}?tab=explore#${QUEST_OPPORTUNITIES_ANCHOR}`}
              className="mt-auto inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
              {t("questOpportunityPreview.seeAll", { count: q.total })}<ArrowRight className="h-3 w-3" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
