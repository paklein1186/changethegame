import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ArrowDown, Sparkles } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { capabilityLabel } from "@/lib/capabilityText";
import { pickQuestOpportunities } from "@/lib/questOpportunityPreview";
import { fetchOpportunities, helperUrl, opportunitiesQueryKey } from "@/components/opportunities/OpportunitiesPanel";

/** L'ancre du panneau « Qui pourrait aider cette quête », plus bas dans l'onglet. */
export const QUEST_OPPORTUNITIES_ANCHOR = "opportunites";

/**
 * Deux ou trois exemples de qui pourrait aider, en regard des besoins de la quête, et un lien vers toutes les
 * opportunités (PA, 2026-12-13). Même requête et même cache que le panneau : rien de plus n'est demandé à la base.
 */
export function QuestOpportunitiesPreview({ questId }: { questId: string }) {
  const { t, i18n } = useTranslation();
  const currentUser = useCurrentUser();
  const { data = [] } = useQuery({
    queryKey: opportunitiesQueryKey(currentUser.id ?? null, null, "all"),
    queryFn: () => fetchOpportunities("all", null),
    staleTime: 60_000,
    enabled: !!currentUser.id,
  });
  const { shown, total } = useMemo(() => pickQuestOpportunities(data, questId), [data, questId]);
  if (!shown.length) return null;

  const goToPanel = (e: React.MouseEvent) => {
    const panel = document.getElementById(QUEST_OPPORTUNITIES_ANCHOR);
    if (!panel) return;
    e.preventDefault();
    panel.scrollIntoView({ behavior: "smooth", block: "start" });
    window.history.replaceState(null, "", `#${QUEST_OPPORTUNITIES_ANCHOR}`);
  };

  return (
    <section aria-labelledby="quest-opportunities-preview" className="mt-4 rounded-xl border border-primary/20 bg-primary/[0.03] p-3 sm:p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h4 id="quest-opportunities-preview" className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Sparkles className="h-4 w-4 text-primary" />{t("questOpportunityPreview.title")}
        </h4>
        <Link to={`/quests/${questId}?tab=explore#${QUEST_OPPORTUNITIES_ANCHOR}`} onClick={goToPanel}
          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
          {t("questOpportunityPreview.seeAll", { count: total })}<ArrowDown className="h-3 w-3" />
        </Link>
      </div>
      <ul className="divide-y divide-border/60">
        {shown.map((o) => {
          const skill = o.capability_label_i18n ? capabilityLabel({ label: o.capability_label, label_i18n: o.capability_label_i18n }, i18n.language) : o.capability_label;
          return (
            <li key={o.match_id} className="grid gap-1 py-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-4">
              <p className="min-w-0 text-xs text-muted-foreground">
                <span className="sr-only">{t("questOpportunityPreview.need")} </span>
                « <span className="text-foreground">{o.need_label}</span> »
              </p>
              <div className="flex min-w-0 items-center gap-2">
                <Avatar className="h-6 w-6 shrink-0">
                  <AvatarImage src={o.helper_avatar ?? undefined} />
                  <AvatarFallback className="text-[10px]">{(o.helper_name ?? "?").slice(0, 1)}</AvatarFallback>
                </Avatar>
                <p className="min-w-0 text-sm leading-snug">
                  <Link to={helperUrl(o)} className="font-medium text-foreground hover:text-primary">{o.helper_name ?? "?"}</Link>{" "}
                  <span className="text-muted-foreground">{t("questOpportunityPreview.couldBring", { what: skill })}</span>
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
