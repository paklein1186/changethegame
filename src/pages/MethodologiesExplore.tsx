import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Compass, Loader2, Plus, Search, X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageShell } from "@/components/PageShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTopics } from "@/hooks/useSupabaseData";
import { translateTopicName } from "@/lib/entityLabels";
import { useEntityMethodologies, useMethodologyFacets, useMethodologyList } from "@/hooks/useMethodologies";
import {
  METHODOLOGY_RELATIONS, entityMethodologyIds, methodologyRelations, parseStructureParam, type MethodologyRelation, type StructureRef,
} from "@/lib/entityMethodologies";
import { METHODOLOGIES_TAB_PATH } from "@/lib/exploreTabs";
import { MethodologyCard } from "@/components/methodology/MethodologyCard";
import { MethodologyEditDialog } from "@/components/methodology/MethodologyEditDialog";
import {
  EMPTY_FILTERS, FACET_KINDS, facetLabel, filterMethodologies, toggleFacet, type MethodologyFilters, audienceLabel, audienceOptions, facetCounts, usedFacetKeys,
} from "@/lib/methodologies";
import { methodologyTitle } from "@/lib/methodologyText";

/**
 * Explorer › Méthodologies (`/explore?tab=methodologies`, PA 2026-12-14) : toutes les méthodologies, avec recherche,
 * maisons et taxonomie climat. `?structure=GUILD:<id>` (ou COMPANY) ne garde que celles qu'une structure référence
 * dans son catalogue (guilde), édite, utilise ou dont ses membres sont praticiens : c'est le « Voir les N » du bloc de
 * sa page.
 */
export default function MethodologiesExplore({ bare = false, guild }: {
  bare?: boolean;
  /**
   * Onglet « Méthodologies » d'une guilde (PA, 2026-12-15) : la même liste, réduite à ses méthodologies (catalogue,
   * éditées, employées, pratiquées par ses membres) avec un choix de lien ; ses admins y créent au nom de la guilde.
   */
  guild?: { id: string; name: string; canCreate: boolean };
}) {
  const { t, i18n } = useTranslation();
  useDocumentTitle(guild ? null : t("methodologies.title"));
  const currentUser = useCurrentUser();
  const { data: items = [], isLoading } = useMethodologyList();
  const { data: facets = [] } = useMethodologyFacets();
  const { data: topics = [] } = useTopics();
  const [filters, setFilters] = useState<MethodologyFilters>(EMPTY_FILTERS);
  const [createOpen, setCreateOpen] = useState(false);
  // « Proposer une méthodologie » depuis un autre écran (Explorer, profil, Mon espace) : ?nouvelle=1 (CREATE_METHODOLOGY_HREF).
  const [params, setParams] = useSearchParams();
  const askedCreate = params.get("nouvelle") === "1";
  const structure: StructureRef | null = guild ? { type: "GUILD", id: guild.id } : parseStructureParam(params.get("structure"));
  const [relation, setRelation] = useState<MethodologyRelation | "all">("all");
  const { data: structureData } = useEntityMethodologies(structure?.type ?? "GUILD", structure?.id);
  const { data: structureName } = useQuery({
    queryKey: ["methodology-structure-name", structure?.type, structure?.id],
    enabled: !!structure && !guild,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data } = await (supabase as any).from(structure!.type === "GUILD" ? "guilds" : "companies")
        .select("name").eq("id", structure!.id).maybeSingle();
      return (data?.name as string | undefined) ?? null;
    },
  });
  const clearStructure = () => {
    const next = new URLSearchParams(params);
    next.delete("structure");
    setParams(next, { replace: true });
  };
  useEffect(() => {
    if (askedCreate && currentUser.id) setCreateOpen(true);
  }, [askedCreate, currentUser.id]);
  const onCreateOpenChange = (open: boolean) => {
    setCreateOpen(open);
    if (!open && askedCreate) {
      const next = new URLSearchParams(params);
      next.delete("nouvelle");
      setParams(next, { replace: true });
    }
  };

  // Classées par le titre affiché, dans la langue de l'interface.
  const relations = useMemo(() => methodologyRelations(structureData), [structureData]);
  const structureIds = useMemo(() => {
    if (!structure) return null;
    if (relation === "all") return entityMethodologyIds(structureData);
    return new Set([...relations].filter(([, r]) => r === relation).map(([id]) => id));
  }, [structure, structureData, relation, relations]);
  const relationCounts = useMemo(() => {
    const counts: Record<MethodologyRelation, number> = { catalog: 0, published: 0, uses: 0, members: 0 };
    for (const r of relations.values()) counts[r] += 1;
    return counts;
  }, [relations]);
  // Ce que les filtres parcourent : tout le catalogue, ou les méthodologies de la structure.
  const scope = useMemo(() => (structureIds ? items.filter((m) => structureIds.has(m.id)) : items), [items, structureIds]);
  const counts = useMemo(() => facetCounts(scope, filters), [scope, filters]);
  const usedFacets = useMemo(() => usedFacetKeys(scope), [scope]);
  const audiences = useMemo(() => audienceOptions(scope, filters), [scope, filters]);
  const shown = useMemo(() => filterMethodologies(scope, filters)
    .map((m) => ({ m, title: methodologyTitle(m, i18n.language) }))
    .sort((a, b) => a.title.localeCompare(b.title, i18n.language))
    .map(({ m }) => m), [scope, filters, i18n.language]);
  const canPropose = guild ? guild.canCreate : true;
  // Seules les maisons qui ont au moins une méthodologie sont proposées.
  const usedTopics = useMemo(() => {
    const used = new Set(items.flatMap((m) => m.topic_ids));
    return (topics as any[]).filter((tp) => used.has(tp.id));
  }, [items, topics]);
  const filtered = filters.search || filters.topicIds.length > 0 || filters.facets.length > 0 || filters.audience;

  return (
    <PageShell bare={bare}>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          {bare ? (
            <h2 className="font-display text-lg font-semibold flex items-center gap-2">
              <Compass className="h-5 w-5 text-primary" /> {guild ? t("methodologies.guildTab.title", { name: guild.name }) : t("methodologies.title")}
            </h2>
          ) : (
            <h1 className="font-display text-3xl font-bold flex items-center gap-2">
              <Compass className="h-7 w-7 text-primary" /> {t("methodologies.title")}
            </h1>
          )}
          <p className="text-muted-foreground mt-1 max-w-2xl">{guild ? t("methodologies.guildTab.subtitle") : t("methodologies.subtitle")}</p>
        </div>
        {!canPropose ? null : currentUser.id ? (
          <Button size="sm" onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4 mr-1" /> {t("methodologies.propose")}</Button>
        ) : (
          <Button size="sm" variant="outline" asChild>
            <Link to={`/login?redirect=${encodeURIComponent(`${METHODOLOGIES_TAB_PATH}&nouvelle=1`)}`}><Plus className="h-4 w-4 mr-1" /> {t("methodologies.propose")}</Link>
          </Button>
        )}
      </div>

      {guild && (
        <div className="mb-4 flex flex-wrap items-center gap-1.5" role="group" aria-label={t("methodologies.guildTab.relation")}>
          {(["all", ...METHODOLOGY_RELATIONS] as const).map((r) => {
            const count = r === "all" ? relations.size : relationCounts[r];
            if (r !== "all" && count === 0) return null;
            return (
              <button key={r} type="button" aria-pressed={relation === r} onClick={() => setRelation(r)}>
                <Badge variant={relation === r ? "default" : "outline"} className="cursor-pointer">
                  {t(`methodologies.guildTab.relations.${r}`)} · {count}
                </Badge>
              </button>
            );
          })}
        </div>
      )}
      {structure && !guild && (
        <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">{t("methodologies.structureFilter")}</span>
          <Badge variant="secondary" className="gap-1">
            {structureName ?? "…"}
            <button type="button" onClick={clearStructure} aria-label={t("methodologies.clearFilters")}><X className="h-3 w-3" /></button>
          </Badge>
        </div>
      )}
      <div className="mb-6 space-y-3 rounded-xl border border-border bg-card/50 p-4">
        <div className="flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" value={filters.search} placeholder={t("methodologies.searchPlaceholder")}
              aria-label={t("methodologies.searchPlaceholder")}
              onChange={(e) => setFilters({ ...filters, search: e.target.value })} />
          </div>
          {usedTopics.length > 0 && (
            <Select value={filters.topicIds[0] ?? "all"} onValueChange={(v) => setFilters({ ...filters, topicIds: v === "all" ? [] : [v] })}>
              <SelectTrigger className="w-[220px]" aria-label={t("methodologies.house")}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("methodologies.allHouses")}</SelectItem>
                {usedTopics.map((tp: any) => <SelectItem key={tp.id} value={tp.id}>{translateTopicName(tp.name, t)}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          {audiences.length > 0 && (
            <Select value={filters.audience || "all"} onValueChange={(v) => setFilters({ ...filters, audience: v === "all" ? "" : v })}>
              <SelectTrigger className="w-[220px]" aria-label={t("methodologies.facets.audience")}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("methodologies.allAudiences")}</SelectItem>
                {audiences.map((a) => (
                  <SelectItem key={a.value} value={a.value} disabled={a.count === 0 && a.value !== filters.audience}>
                    {audienceLabel(a.value, i18n.language)} ({a.count})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
        {/* Seules les valeurs portées par au moins une fiche sont proposées, avec leur nombre compte tenu des autres
            filtres ; une sorte de facette encore vide (approche, durée tant que les fiches ne sont pas enrichies) disparaît. */}
        {FACET_KINDS.map((kind) => {
          const values = facets.filter((f) => f.kind === kind && usedFacets.has(`${kind}:${f.code}`));
          if (values.length === 0) return null;
          return (
            <div key={kind} className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-muted-foreground w-24">{t(`methodologies.facets.${kind}`)}</span>
              {values.map((f) => {
                const on = filters.facets.some((v) => v.kind === kind && v.code === f.code);
                const count = counts.get(`${kind}:${f.code}`) ?? 0;
                return (
                  <button key={f.code} type="button" aria-pressed={on} disabled={!on && count === 0}
                    className="disabled:cursor-not-allowed disabled:opacity-40"
                    onClick={() => setFilters({ ...filters, facets: toggleFacet(filters.facets, { kind, code: f.code }) })}>
                    <Badge variant={on ? "default" : "outline"} className="cursor-pointer text-xs tabular-nums">
                      {facetLabel(f, i18n.language)} <span className="ml-1 opacity-70">{count}</span>
                    </Badge>
                  </button>
                );
              })}
            </div>
          );
        })}
        {filtered && (
          <Button variant="ghost" size="sm" onClick={() => setFilters(EMPTY_FILTERS)}>
            <X className="h-3.5 w-3.5 mr-1" /> {t("methodologies.clearFilters")}
          </Button>
        )}
      </div>

      {isLoading && <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>}
      {!isLoading && shown.length === 0 && (
        <p className="text-muted-foreground">{guild && relations.size === 0 ? t("methodologies.guildTab.empty") : items.length === 0 ? t("methodologies.empty") : t("methodologies.noMatch")}</p>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((m) => <MethodologyCard key={m.id} item={m} facets={facets} />)}
      </div>

      <MethodologyEditDialog open={createOpen} onOpenChange={onCreateOpenChange}
        initialPublisher={guild ? { type: "GUILD", id: guild.id, name: guild.name } : undefined} />
    </PageShell>
  );
}
