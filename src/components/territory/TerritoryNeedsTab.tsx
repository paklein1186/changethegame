/**
 * Besoins d'un territoire (PA, 2026-12-15) : ce que les quêtes du territoire et de tout ce qu'il contient demandent,
 * pour qu'un acteur du lieu voie d'un coup d'œil où il peut aider. Une seule requête (`territory_needs`), lue avec
 * les droits de la personne ; chaque besoin mène à sa quête, là où l'on propose son aide (un visiteur sans compte
 * passe d'abord par l'inscription, puis revient au besoin).
 *  - TerritoryNeedsTab : l'onglet (`?tab=needs`), filtres par catégorie et sous-territoire, plus récents d'abord ;
 *  - TerritoryNeedsPreview : l'aperçu du Résumé (3 au plus), caché quand il n'y a rien.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { formatDistanceToNow } from "date-fns";
import { enUS, fr } from "date-fns/locale";
import { ArrowRight, HandHeart, Loader2, MapPin, Shield, Wallet } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { territoryName } from "@/lib/territoryName";
import { highlightExcerpt } from "@/lib/territoryHighlights";
import {
  TERRITORY_NEEDS_PAGE, TERRITORY_NEEDS_PREVIEW, TERRITORY_NEEDS_TAB,
  missionBudgetLabel, needHelpLink, normalizeTerritoryNeeds, territoryNeedsArgs,
  type TerritoryNeed, type TerritoryNeedsFilters,
} from "@/lib/territoryNeeds";

async function fetchTerritoryNeeds(territoryId: string, filters: TerritoryNeedsFilters, limit: number, offset: number) {
  const { data, error } = await (supabase as any).rpc("territory_needs", territoryNeedsArgs(territoryId, filters, limit, offset));
  if (error) throw error;
  return normalizeTerritoryNeeds(data);
}

/* ── Une carte de besoin ── */
function NeedCard({ need, territoryId, compact = false }: { need: TerritoryNeed; territoryId: string; compact?: boolean }) {
  const { t, i18n } = useTranslation();
  const currentUser = useCurrentUser();
  const lang = i18n.language?.startsWith("fr") ? "fr" : "en";
  const place = need.territory_id && need.territory_id !== territoryId
    ? territoryName({ name: need.territory_name, name_i18n: need.territory_name_i18n }, i18n.language)
    : null;
  const budget = missionBudgetLabel(need.mission_budget_min, need.mission_budget_max, lang);
  const excerpt = highlightExcerpt(need.description, compact ? 110 : 180);
  const ago = need.created_at
    ? formatDistanceToNow(new Date(need.created_at), { addSuffix: true, locale: lang === "fr" ? fr : enUS })
    : null;
  return (
    <li className="rounded-xl border border-border bg-card p-4 flex flex-col gap-2 min-w-0" data-testid="territory-need">
      <div className="flex items-start justify-between gap-2">
        <p className="font-medium text-sm text-foreground leading-snug">{need.title}</p>
        <Badge variant="outline" className="text-[10px] shrink-0">{t(`matchOpportunities.category.${need.category}`, need.category)}</Badge>
      </div>
      {excerpt && <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">{excerpt}</p>}
      <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-foreground/80 line-clamp-1">{t("territoryNeeds.forQuest", { quest: need.quest_title })}</span>
        {need.guild_name && <span className="inline-flex items-center gap-1"><Shield className="h-3 w-3" />{need.guild_name}</span>}
        {place && <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />{place}</span>}
      </p>
      <div className="mt-auto pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border/60">
        <span className="text-[11px] text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1">
          {budget && (
            <span className="inline-flex items-center gap-1 text-foreground/80">
              <Wallet className="h-3 w-3" /> {t("territoryNeeds.budget", { amount: budget.text })}
            </span>
          )}
          {ago && <span>{t("territoryNeeds.postedAgo", { ago })}</span>}
        </span>
        <Button asChild size="sm" variant="outline" className="h-8 gap-1">
          <Link to={needHelpLink(need, !!currentUser.id)}>
            <HandHeart className="h-3.5 w-3.5" /> {t("territoryNeeds.help")}
          </Link>
        </Button>
      </div>
    </li>
  );
}

/* ── Filtre en pastilles (catégories) ── */
function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "shrink-0 rounded-full border px-3 py-1 text-xs transition-colors",
        active ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-primary/40",
      )}
    >
      {children}
    </button>
  );
}

/* ── L'onglet ── */
export function TerritoryNeedsTab({ territoryId, territoryName: name }: { territoryId: string; territoryName: string }) {
  const { t, i18n } = useTranslation();
  const currentUser = useCurrentUser();
  const [category, setCategory] = useState<string>("all");
  const [within, setWithin] = useState<string>("all");
  const filters: TerritoryNeedsFilters = { category, within };

  // Une requête par page ; les filtres proposés (catégories, sous-territoires) comptent tout le territoire, sans les
  // filtres, donc n'importe quelle réponse les porte : on garde la précédente pendant qu'un filtre se charge.
  const pages = useInfiniteQuery({
    queryKey: ["territory-needs", territoryId, category, within],
    enabled: !!territoryId,
    staleTime: 60_000,
    initialPageParam: 0,
    placeholderData: keepPreviousData,
    queryFn: ({ pageParam }) => fetchTerritoryNeeds(territoryId, filters, TERRITORY_NEEDS_PAGE, pageParam as number),
    getNextPageParam: (last, all) => {
      const loaded = all.reduce((n, p) => n + p.needs.length, 0);
      return last.needs.length === TERRITORY_NEEDS_PAGE && loaded < last.total ? loaded : undefined;
    },
  });

  const first = pages.data?.pages[0];
  const needs = (pages.data?.pages ?? []).flatMap((p) => p.needs);
  const total = first?.total ?? 0;
  const categories = first?.categories ?? [];
  const areas = first?.areas ?? [];
  const filtered = category !== "all" || within !== "all";

  return (
    <section className="space-y-4">
      <div>
        <h2 className="font-display text-lg font-semibold text-foreground flex items-center gap-2">
          <HandHeart className="h-5 w-5 text-primary" /> {t("territoryNeeds.title", { name })}
        </h2>
        <p className="text-sm text-muted-foreground mt-0.5">{t("territoryNeeds.hint")}</p>
      </div>

      {(categories.length > 1 || areas.length > 0) && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          {categories.length > 1 ? (
            <div className="flex gap-1.5 overflow-x-auto scrollbar-none -mx-1 px-1 pb-1" role="group" aria-label={t("territoryNeeds.filterCategory")}>
              <Chip active={category === "all"} onClick={() => setCategory("all")}>{t("territoryNeeds.allCategories")}</Chip>
              {categories.map((c) => (
                <Chip key={c.category} active={category === c.category} onClick={() => setCategory(c.category)}>
                  {t(`matchOpportunities.category.${c.category}`, c.category)} · {c.count}
                </Chip>
              ))}
            </div>
          ) : <span />}
          {areas.length > 0 && (
            <Select value={within} onValueChange={setWithin}>
              <SelectTrigger className="h-8 w-full sm:w-56 text-xs" aria-label={t("territoryNeeds.filterArea")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("territoryNeeds.allAreas", { name })}</SelectItem>
                {areas.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {territoryName(a, i18n.language)} · {a.count}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
      )}

      {pages.isLoading ? (
        <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      ) : needs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-6 text-center">
          <HandHeart className="h-8 w-8 mx-auto mb-2 text-muted-foreground/40" />
          <p className="text-sm font-medium text-foreground">
            {filtered ? t("territoryNeeds.emptyFiltered") : t("territoryNeeds.empty")}
          </p>
          {filtered ? (
            <Button variant="link" size="sm" onClick={() => { setCategory("all"); setWithin("all"); }}>
              {t("territoryNeeds.clearFilters")}
            </Button>
          ) : currentUser.id ? (
            <p className="text-xs text-muted-foreground mt-1">
              {t("territoryNeeds.publishHint")}{" "}
              <Link to="/work?tab=quests" className="text-primary hover:underline">{t("territoryNeeds.publishLink")}</Link>
            </p>
          ) : null}
        </div>
      ) : (
        <>
          {filtered && <p className="text-xs text-muted-foreground">{t("territoryNeeds.count", { count: total })}</p>}
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {needs.map((n) => <NeedCard key={n.id} need={n} territoryId={territoryId} />)}
          </ul>
          {pages.hasNextPage && (
            <div className="flex justify-center">
              <Button variant="outline" size="sm" onClick={() => pages.fetchNextPage()} disabled={pages.isFetchingNextPage}>
                {pages.isFetchingNextPage && <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />}
                {t("territoryNeeds.more")}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

/* ── L'aperçu du Résumé : seulement s'il y a des besoins ── */
export function TerritoryNeedsPreview({ territoryId, territoryName: name }: { territoryId: string; territoryName: string }) {
  const { t } = useTranslation();
  const { data } = useQuery({
    queryKey: ["territory-needs", territoryId, "preview"],
    enabled: !!territoryId,
    staleTime: 120_000,
    queryFn: () => fetchTerritoryNeeds(territoryId, {}, TERRITORY_NEEDS_PREVIEW, 0),
  });
  if (!data || data.needs.length === 0) return null;
  return (
    <section>
      <div className="flex items-end justify-between gap-3 mb-4">
        <div>
          <h3 className="font-display text-lg font-semibold text-foreground flex items-center gap-2">
            <HandHeart className="h-5 w-5 text-primary" /> {t("territoryNeeds.previewTitle")}
          </h3>
          <p className="text-sm text-muted-foreground mt-0.5">{t("territoryNeeds.previewHint", { name })}</p>
        </div>
        <Link to={`/territories/${territoryId}?tab=${TERRITORY_NEEDS_TAB}`} className="text-sm text-primary hover:underline flex items-center gap-1 shrink-0">
          {t("territoryNeeds.seeAll", { count: data.total })} <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {data.needs.map((n) => <NeedCard key={n.id} need={n} territoryId={territoryId} compact />)}
      </ul>
    </section>
  );
}
