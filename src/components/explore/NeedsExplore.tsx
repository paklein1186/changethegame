import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { needSignupLink } from "@/lib/territoryNeeds";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useNeedTranslations } from "@/hooks/useNeedTranslations";
import { isTranslated, translated, translatedOrNull } from "@/lib/needText";
import { HandHelping, MapPin, Search, Sparkles, Users, Globe2, Loader2, Send, ArrowRight, Check, Building2, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { needsScope, paramsForScope, type NeedsScope } from "@/lib/needsForMe";
import { HelpOnMyQuests } from "@/components/explore/HelpOnMyQuests";
import { NeedsForMe } from "@/components/explore/NeedsForMe";
import { AddJobDialog } from "@/components/AddJobDialog";
import { contractLabelKey, isMissingFunction, structureNeedBearer, structureNeedPath } from "@/lib/structureNeeds";
import { OfferHelpDialog } from "@/components/needs/OfferHelpDialog";
import { capabilityLabel } from "@/lib/capabilityText";
import { asQuestNeedRow, filteredNeedsArgs, hasExtraFilter, needsExtraFilters, splitFilterOptions, type FilterOption } from "@/lib/needsFilters";

/** Catégories des besoins de quête (mêmes valeurs que QuestNeedsManager). */
const CATEGORIES = ["SKILLS", "RESOURCES", "FUNDING", "TOOLS", "PLACE", "MENTORSHIP", "VISIBILITY", "PARTNERSHIPS", "VOLUNTEER", "GENERAL"];
type Scope = NeedsScope;
const PAGE = 30;

interface NeedRow {
  /** « quest » : besoin écrit dans une quête ; « structure » : besoin sans quête (ancienne offre d'emploi). */
  need_kind?: "quest" | "structure";
  need_id: string;
  title: string;
  description: string | null;
  category: string;
  created_at: string;
  quest_id: string;
  quest_title: string;
  owner_id: string;
  owner_name: string | null;
  guild_id: string | null;
  guild_name: string | null;
  guild_logo: string | null;
  territory_names: string[] | null;
  match_score: number | null;
  match_label: string | null;
  match_owner_type: string | null;
  match_owner_name: string | null;
  is_mine: boolean;
  my_proposal_pending: boolean;
  bearer_type?: string | null;
  bearer_id?: string | null;
  bearer_name?: string | null;
  contract_type?: string | null;
  location_text?: string | null;
  total_count: number;
}

interface TerritoryRow { territory_id: string; name: string; level: string; need_count: number }

const LEVEL_GROUPS: { key: string; levels: string[] }[] = [
  { key: "regions", levels: ["NATIONAL", "REGION", "PROVINCE", "BIOREGION"] },
  { key: "places", levels: ["TOWN", "LOCALITY", "OTHER"] },
];

/**
 * Onglet « Besoins » d'Explorer : les besoins ouverts des quêtes et de leurs guildes, et, dans « Tous les besoins »,
 * les besoins sans quête d'une organisation ou d'une personne (anciennes offres d'emploi, PA, 2026-12-14 :
 * `explore_open_needs`, `src/lib/structureNeeds.ts`).
 * Par défaut, « Pour moi » : les quêtes ouvertes et leurs besoins qu'une compétence confirmée de la personne
 * rejoint (`NeedsForMe`, qui remplace l'ancien onglet « Opportunités », décision de PA du 2026-12-14) ; elle peut
 * élargir à ses guildes ou à tous les besoins. Une personne sans compte voit tous les besoins.
 * Filtres (territoire, catégorie, recherche, portée) gardés dans l'adresse : une vue se partage telle quelle.
 */
export function NeedsExplore() {
  const { t, i18n } = useTranslation();
  const currentUser = useCurrentUser();
  const isGuest = !currentUser.id;
  const [params, setParams] = useSearchParams();
  const qc = useQueryClient();
  const [offerFor, setOfferFor] = useState<NeedRow | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);

  const scope: Scope = needsScope(params, isGuest);
  const forMe = scope === "me";
  const territory = params.get("territory") ?? "";
  const category = params.get("category") ?? "";
  const extra = needsExtraFilters(params);
  const filtered = hasExtraFilter(extra);
  const [search, setSearch] = useState(params.get("q") ?? "");
  const [query, setQuery] = useState(search);
  const [limit, setLimit] = useState(PAGE);

  const setScope = (value: Scope) => {
    const next = paramsForScope(params, value);
    if (isGuest) next.delete("scope");
    setParams(next, { replace: true });
    setLimit(PAGE);
  };

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
    setLimit(PAGE);
  };

  // Recherche : on attend la fin de la frappe avant d'interroger la base.
  useEffect(() => {
    const h = window.setTimeout(() => { setQuery(search.trim()); if (search.trim() !== (params.get("q") ?? "")) setParam("q", search.trim()); }, 300);
    return () => window.clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  // ?offer=<need id> (from Pi or a shared link): open the offer form for that need, then drop the parameter.
  const offerParam = params.get("offer") ?? "";
  useEffect(() => {
    if (!offerParam || isGuest) return;
    let cancelled = false;
    (async () => {
      const { data: need } = await (supabase as any).from("quest_needs")
        .select("id, title, description, category, created_at, quest_id, quests(title, created_by_user_id, guild_id)")
        .eq("id", offerParam).maybeSingle();
      const { data: pending } = await (supabase as any).from("quest_proposals")
        .select("id").eq("need_id", offerParam).eq("proposer_type", "USER").eq("proposer_id", currentUser.id)
        .eq("status", "PENDING").limit(1);
      if (cancelled) return;
      const next = new URLSearchParams(params);
      next.delete("offer");
      setParams(next, { replace: true });
      if (!need) {
        toast.error(t("needsExplore.offerNotFound"));
        return;
      }
      setOfferFor({
        need_id: need.id, title: need.title, description: need.description, category: need.category ?? "GENERAL",
        created_at: need.created_at, quest_id: need.quest_id, quest_title: need.quests?.title ?? "",
        owner_id: need.quests?.created_by_user_id ?? "", owner_name: null, guild_id: need.quests?.guild_id ?? null,
        guild_name: null, guild_logo: null, territory_names: null, match_score: null, match_label: null,
        match_owner_type: null, match_owner_name: null, is_mine: false, my_proposal_pending: !!pending?.length, total_count: 0,
      });
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offerParam, isGuest, currentUser.id]);

  const { data: territories = [] } = useQuery({
    queryKey: ["explore-needs-territories"],
    enabled: !forMe,
    queryFn: async (): Promise<TerritoryRow[]> => {
      let { data, error } = await (supabase as any).rpc("explore_open_needs_territories");
      if (isMissingFunction(error)) ({ data, error } = await (supabase as any).rpc("explore_needs_territories"));
      if (error) throw error;
      return data ?? [];
    },
    staleTime: 5 * 60_000,
  });

  // Thèmes et guildes administrées qui ont des besoins ouverts, et compétences confirmées de la personne.
  const { data: filterOptions = [] } = useQuery({
    queryKey: ["explore-needs-filter-options", currentUser.id],
    enabled: !forMe,
    queryFn: async (): Promise<FilterOption[]> => {
      const { data, error } = await (supabase as any).rpc("explore_needs_filter_options");
      if (isMissingFunction(error)) return [];
      if (error) throw error;
      return data ?? [];
    },
    staleTime: 5 * 60_000,
  });
  const { topics: topicOptions, guilds: guildOptions } = useMemo(() => splitFilterOptions(filterOptions), [filterOptions]);
  const { data: mySkills = [] } = useQuery({
    queryKey: ["explore-needs-my-skills", currentUser.id],
    enabled: !!currentUser.id && !forMe,
    queryFn: async (): Promise<{ id: string; label: string; label_i18n: Record<string, string> | null }[]> => {
      const { data, error } = await (supabase as any).from("capabilities")
        .select("id, label, label_i18n").eq("owner_type", "profile").eq("owner_id", currentUser.id).eq("status", "confirmed")
        .order("label");
      if (error) throw error;
      return data ?? [];
    },
    staleTime: 5 * 60_000,
  });

  // Territoire principal de la personne, pour le raccourci « Près de chez moi ».
  const { data: homeTerritory } = useQuery({
    queryKey: ["my-primary-territory", currentUser.id],
    enabled: !!currentUser.id && !forMe,
    queryFn: async () => {
      const { data } = await (supabase as any).from("user_territories")
        .select("territory_id, is_primary, territories(name)").eq("user_id", currentUser.id)
        .order("is_primary", { ascending: false }).limit(1).maybeSingle();
      return data ? { id: data.territory_id as string, name: (data.territories?.name ?? "") as string } : null;
    },
    staleTime: 10 * 60_000,
  });

  const { data: rows = [], isLoading, isFetching } = useQuery({
    queryKey: ["explore-needs", scope, territory, category, query, limit, currentUser.id, extra.skill, extra.guild, extra.topic],
    enabled: !forMe,
    queryFn: async (): Promise<NeedRow[]> => {
      const args = {
        p_scope: scope,
        p_territory_id: territory || null,
        p_category: category || null,
        p_query: query || null,
        p_limit: limit,
        p_offset: 0,
      };
      // Compétence, guilde ou thème choisis : les besoins des quêtes seuls, filtrés en base (20270119640000).
      if (filtered) {
        const res = await (supabase as any).rpc("explore_needs_filtered", filteredNeedsArgs(args, extra));
        if (!isMissingFunction(res.error)) {
          if (res.error) throw res.error;
          return ((res.data ?? []) as any[]).map(asQuestNeedRow) as NeedRow[];
        }
      }
      let { data, error } = await (supabase as any).rpc("explore_open_needs", args);
      // Code publié avant la migration 20270118170000 : les besoins des quêtes seuls, plutôt qu'un onglet vide.
      if (isMissingFunction(error)) ({ data, error } = await (supabase as any).rpc("explore_needs", args));
      if (error) throw error;
      return data ?? [];
    },
    placeholderData: (prev) => prev,
  });
  const total = rows[0]?.total_count ?? 0;
  // Titre et description dans la langue de l'interface (PA, 28/12) ; l'original sinon.
  const tr = useNeedTranslations("quest_needs", rows.filter((r) => r.need_kind !== "structure").map((r) => r.need_id));

  const territoryName = useMemo(
    () => territories.find((x) => x.territory_id === territory)?.name ?? (homeTerritory?.id === territory ? homeTerritory?.name : ""),
    [territories, territory, homeTerritory],
  );

  const scopes: { value: Scope; icon: typeof Sparkles; hidden?: boolean }[] = [
    { value: "me", icon: Sparkles, hidden: isGuest },
    { value: "me_and_guilds", icon: Users, hidden: isGuest },
    { value: "all", icon: Globe2 },
  ];

  const matchText = (r: NeedRow) =>
    r.match_owner_type === "guild" && r.match_owner_name
      ? t("needsExplore.matchGuild", { skill: r.match_label, guild: r.match_owner_name })
      : t("needsExplore.matchMe", { skill: r.match_label });

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground max-w-2xl">{t(isGuest ? "needsExplore.introGuest" : "needsExplore.intro")}</p>

      {/* Portée : mes compétences → élargie à mes guildes → tout */}
      <div className="flex flex-wrap items-center gap-2">
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("needsExplore.scopeLabel")}>
        {scopes.filter((s) => !s.hidden).map(({ value, icon: Icon }) => (
          <button
            key={value}
            role="radio"
            aria-checked={scope === value}
            onClick={() => setScope(value)}
            className={cn(
 "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium border transition-all",
              scope === value
                ? "bg-primary text-primary-foreground border-primary"
                : "border-border text-muted-foreground hover:border-primary/40 hover:text-foreground",
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            {t(`needsExplore.scope.${value}`)}
          </button>
        ))}
      </div>
        {/* Un besoin sans quête, pour soi ou pour une organisation qu'on administre (ancien « Publier une offre »). */}
        {!isGuest && (
          <Button size="sm" variant="outline" className="ml-auto gap-1.5" onClick={() => setPublishOpen(true)}>
            <Plus className="h-3.5 w-3.5" /> {t("structureNeeds.publish")}
          </Button>
        )}
      </div>

      {forMe && currentUser.id ? (
        <div className="space-y-8">
          <NeedsForMe userId={currentUser.id} onWiden={setScope} />
          {/* « Pour moi » écarte ses propres quêtes : ici, qui pourrait aider sur elles (PA, 28/12). */}
          <HelpOnMyQuests userId={currentUser.id} />
        </div>
      ) : (
      <>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("needsExplore.search")} className="pl-9" />
        </div>
        <Select value={territory || "any"} onValueChange={(v) => setParam("territory", v === "any" ? "" : v)}>
          <SelectTrigger className="w-full sm:w-56">
            <div className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
              <MapPin className="h-3.5 w-3.5 shrink-0" />
              <div className="truncate">{territory ? territoryName || t("needsExplore.anyPlace") : t("needsExplore.anyPlace")}</div>
            </div>
          </SelectTrigger>
          <SelectContent className="max-h-80">
            <SelectItem value="any">{t("needsExplore.anyPlace")}</SelectItem>
            {homeTerritory && (
              <SelectItem value={homeTerritory.id}>{t("needsExplore.nearMe", { place: homeTerritory.name })}</SelectItem>
            )}
            {LEVEL_GROUPS.map((g) => {
              const items = territories.filter((x) => g.levels.includes(x.level) && x.territory_id !== homeTerritory?.id);
              return items.length ? (
                <SelectGroup key={g.key}>
                  <SelectLabel>{t(`needsExplore.levels.${g.key}`)}</SelectLabel>
                  {items.map((x) => (
                    <SelectItem key={x.territory_id} value={x.territory_id}>{x.name} ({x.need_count})</SelectItem>
                  ))}
                </SelectGroup>
              ) : null;
            })}
          </SelectContent>
        </Select>
        <Select value={category || "any"} onValueChange={(v) => setParam("category", v === "any" ? "" : v)}>
          <SelectTrigger className="w-full sm:w-48"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="any">{t("needsExplore.anyCategory")}</SelectItem>
            {CATEGORIES.map((c) => (
              <SelectItem key={c} value={c}>{t(`matchOpportunities.category.${c}`, c)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {mySkills.length > 0 && (
          <Select value={extra.skill || "any"} onValueChange={(v) => setParam("skill", v === "any" ? "" : v)}>
            <SelectTrigger className="w-full sm:w-56" aria-label={t("needsExplore.filters.skill")}><SelectValue /></SelectTrigger>
            <SelectContent className="max-h-80">
              <SelectItem value="any">{t("needsExplore.filters.anySkill")}</SelectItem>
              {mySkills.map((c) => (
                <SelectItem key={c.id} value={c.id}>{capabilityLabel(c, i18n.language)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {guildOptions.length > 0 && (
          <Select value={extra.guild || "any"} onValueChange={(v) => setParam("guild", v === "any" ? "" : v)}>
            <SelectTrigger className="w-full sm:w-56" aria-label={t("needsExplore.filters.guild")}><SelectValue /></SelectTrigger>
            <SelectContent className="max-h-80">
              <SelectItem value="any">{t("needsExplore.filters.anyGuild")}</SelectItem>
              {guildOptions.map((g) => (
                <SelectItem key={g.id} value={g.id}>{g.label} ({g.need_count})</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {topicOptions.length > 0 && (
          <Select value={extra.topic || "any"} onValueChange={(v) => setParam("topic", v === "any" ? "" : v)}>
            <SelectTrigger className="w-full sm:w-56" aria-label={t("needsExplore.filters.topic")}><SelectValue /></SelectTrigger>
            <SelectContent className="max-h-80">
              <SelectItem value="any">{t("needsExplore.filters.anyTopic")}</SelectItem>
              {topicOptions.map((x) => (
                <SelectItem key={x.id} value={x.id}>{x.label} ({x.need_count})</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {isFetching && !isLoading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label={t("needsExplore.loading")} />}
      </div>

      {!isLoading && (
        <p className="text-xs text-muted-foreground">
          {t("needsExplore.count", { count: total })}
          {filtered && <> · {t("needsExplore.filters.questsOnly")}</>}
        </p>
      )}

      {isLoading ? (
        <p className="text-sm text-muted-foreground flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> {t("needsExplore.loading")}</p>
      ) : rows.length === 0 ? (
        <div className="rounded-xl border border-border bg-card/50 p-8 text-center space-y-3">
          <HandHelping className="h-10 w-10 text-muted-foreground mx-auto" />
          <p className="text-muted-foreground">
            {scope === "all" ? t("needsExplore.emptyAll") : t("needsExplore.emptyMe")}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {scope !== "all" && (
              <Button size="sm" variant="outline" onClick={() => setScope("all")}>{t("needsExplore.widenAll")}</Button>
            )}
            {scope !== "all" && currentUser.id && (
              <Button size="sm" variant="ghost" asChild><Link to={`/users/${currentUser.id}?tab=competences`}>{t("needsExplore.completeSkills")}</Link></Button>
            )}
            {(territory || category || query || filtered) && (
              <Button size="sm" variant="ghost" onClick={() => { setSearch(""); setParams(new URLSearchParams({ tab: "needs", ...(params.get("scope") ? { scope: params.get("scope")! } : {}) }), { replace: true }); }}>
                {t("needsExplore.clearFilters")}
              </Button>
            )}
          </div>
        </div>
      ) : (
        <>
          <ul className="grid gap-3 md:grid-cols-2">
            {rows.map((r) => r.need_kind === "structure" ? (
              <StructureNeedCard key={`s-${r.need_id}`} row={r} />
            ) : (
              <li key={r.need_id} className="rounded-xl border border-border bg-card p-4 flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="outline" className="text-[11px]">{t(`matchOpportunities.category.${r.category}`, r.category)}</Badge>
                  {r.is_mine && <Badge variant="secondary" className="text-[11px]">{t("needsExplore.yourQuest")}</Badge>}
                  {(r.territory_names ?? []).length > 0 && (
                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <MapPin className="h-3 w-3" /> {(r.territory_names ?? []).join(", ")}
                    </span>
                  )}
                </div>
                <div className="min-w-0">
                  <h3 className="font-semibold leading-snug text-balance" title={isTranslated(r.title, tr[r.need_id]?.title, i18n.language) ? r.title : undefined}>
                    {translated(r.title, tr[r.need_id]?.title, i18n.language)}
                  </h3>
                  {r.description && <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{translatedOrNull(r.description, tr[r.need_id]?.text, i18n.language)}</p>}
                </div>
                <p className="text-xs text-muted-foreground">
                  {t("needsExplore.forQuest")}{" "}
                  <Link to={`/quests/${r.quest_id}`} className="font-medium text-foreground hover:text-primary">{r.quest_title}</Link>
                  {r.guild_id && r.guild_name && (
                    <>
                      {" · "}
                      <Link to={`/guilds/${r.guild_id}`} className="hover:text-primary">{r.guild_name}</Link>
                    </>
                  )}
                </p>
                {!r.is_mine && r.match_label && r.match_score !== null && r.match_score >= 0.36 && (
                  <p className="text-xs rounded-md bg-primary/5 text-primary px-2.5 py-1.5 flex items-start gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 mt-px shrink-0" />
                    <span>{matchText(r)}</span>
                  </p>
                )}
                <div className="mt-auto flex flex-wrap gap-2">
                  {!r.is_mine && currentUser.id && (
                    r.my_proposal_pending ? (
                      <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setOfferFor(r)}>
                        <Check className="h-3.5 w-3.5" /> {t("needsExplore.offerSent")}
                      </Button>
                    ) : (
                      <Button size="sm" className="gap-1.5" onClick={() => setOfferFor(r)}>
                        <HandHelping className="h-3.5 w-3.5" /> {t("needsExplore.offerHelp")}
                      </Button>
                    )
                  )}
                  {!currentUser.id && (
                    <Button size="sm" asChild><Link to={needSignupLink({ id: r.need_id, quest_id: r.quest_id })}>{t("needsExplore.loginToHelp")}</Link></Button>
                  )}
                  <Button size="sm" variant="outline" className="gap-1.5" asChild>
                    <Link to={`/quests/${r.quest_id}`}>{t("needsExplore.seeQuest")} <ArrowRight className="h-3.5 w-3.5" /></Link>
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          {rows.length < total && (
            <div className="flex justify-center">
              <Button variant="outline" size="sm" onClick={() => setLimit((l) => Math.min(l + PAGE, 100))} disabled={isFetching || limit >= 100}>
                {isFetching ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : null}
                {t("needsExplore.more")}
              </Button>
            </div>
          )}
        </>
      )}
      </>
      )}

      <OfferHelpDialog
        need={offerFor}
        onClose={() => setOfferFor(null)}
        onSent={() => qc.invalidateQueries({ queryKey: ["explore-needs"] })}
      />

      {!isGuest && <AddJobDialog open={publishOpen} onOpenChange={setPublishOpen} />}
    </div>
  );
}

/** Un besoin sans quête : qui le porte (repère visible), le besoin, et sa page. */
function StructureNeedCard({ row }: { row: NeedRow }) {
  const { t } = useTranslation();
  const bearer = structureNeedBearer(row);
  const contract = contractLabelKey(row.contract_type);
  const places = (row.territory_names ?? []).length > 0 ? (row.territory_names ?? []).join(", ") : row.location_text;
  return (
    <li className="rounded-xl border border-border bg-card p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant="secondary" className="text-[11px] gap-1"><Building2 className="h-3 w-3" /> {t(bearer.labelKey)}</Badge>
        <Badge variant="outline" className="text-[11px]">{t(`matchOpportunities.category.${row.category}`, row.category)}</Badge>
        {contract && <Badge variant="outline" className="text-[11px]">{t(contract)}</Badge>}
        {row.is_mine && <Badge variant="secondary" className="text-[11px]">{t("structureNeeds.yours")}</Badge>}
        {places && (
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <MapPin className="h-3 w-3" /> {places}
          </span>
        )}
      </div>
      <div className="min-w-0">
        <h3 className="font-semibold leading-snug text-balance">
          <Link to={structureNeedPath(row.need_id)} className="hover:text-primary">{row.title}</Link>
        </h3>
        {row.description && <p className="text-sm text-muted-foreground mt-1 line-clamp-2 whitespace-pre-line">{row.description}</p>}
      </div>
      {bearer.name && (
        <p className="text-xs text-muted-foreground">
          {t("structureNeeds.carriedBy")}{" "}
          {bearer.link
            ? <Link to={bearer.link} className="font-medium text-foreground hover:text-primary">{bearer.name}</Link>
            : <span className="font-medium text-foreground">{bearer.name}</span>}
        </p>
      )}
      <div className="mt-auto flex flex-wrap gap-2">
        <Button size="sm" variant="outline" className="gap-1.5" asChild>
          <Link to={structureNeedPath(row.need_id)}>{t("structureNeeds.seeNeed")} <ArrowRight className="h-3.5 w-3.5" /></Link>
        </Button>
      </div>
    </li>
  );
}

/**
 * « Proposer mon aide » : crée la fiche d'apport liée au besoin (une contribution de la quête, propose_need_contribution)
 * et prévient le commanditaire et les responsables de la quête. On peut répondre à plusieurs : chaque co-répondant
 * choisi reçoit une invitation qu'il accepte ou refuse (décision de PA du 2026-12-15). La suite se passe sur la fiche
 * (/apports/:id) : conversation, échange découverte, décision, réalisation.
 */
