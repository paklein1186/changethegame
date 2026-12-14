import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Compass, Loader2, Plus, Search, X } from "lucide-react";
import { PageShell } from "@/components/PageShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTopics } from "@/hooks/useSupabaseData";
import { translateTopicName } from "@/lib/entityLabels";
import { useMethodologyFacets, useMethodologyList } from "@/hooks/useMethodologies";
import { MethodologyCard } from "@/components/methodology/MethodologyCard";
import { MethodologyEditDialog } from "@/components/methodology/MethodologyEditDialog";
import {
  EMPTY_FILTERS, FACET_KINDS, facetLabel, filterMethodologies, toggleFacet, type MethodologyFilters,
} from "@/lib/methodologies";
import { methodologyTitle } from "@/lib/methodologyText";

/** /methodologies : toutes les méthodologies, avec recherche, maisons et taxonomie climat (aléa, échelle, durée, public). */
export default function MethodologiesList() {
  const { t, i18n } = useTranslation();
  useDocumentTitle(t("methodologies.title"));
  const currentUser = useCurrentUser();
  const { data: items = [], isLoading } = useMethodologyList();
  const { data: facets = [] } = useMethodologyFacets();
  const { data: topics = [] } = useTopics();
  const [filters, setFilters] = useState<MethodologyFilters>(EMPTY_FILTERS);
  const [createOpen, setCreateOpen] = useState(false);
  // « Proposer une méthodologie » depuis un autre écran (Explorer, profil, Mon espace) : /methodologies?nouvelle=1.
  const [params, setParams] = useSearchParams();
  const askedCreate = params.get("nouvelle") === "1";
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
  const shown = useMemo(() => filterMethodologies(items, filters)
    .map((m) => ({ m, title: methodologyTitle(m, i18n.language) }))
    .sort((a, b) => a.title.localeCompare(b.title, i18n.language))
    .map(({ m }) => m), [items, filters, i18n.language]);
  // Seules les maisons qui ont au moins une méthodologie sont proposées.
  const usedTopics = useMemo(() => {
    const used = new Set(items.flatMap((m) => m.topic_ids));
    return (topics as any[]).filter((tp) => used.has(tp.id));
  }, [items, topics]);
  const filtered = filters.search || filters.topicIds.length > 0 || filters.facets.length > 0 || filters.audience;

  return (
    <PageShell>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold flex items-center gap-2">
            <Compass className="h-7 w-7 text-primary" /> {t("methodologies.title")}
          </h1>
          <p className="text-muted-foreground mt-1 max-w-2xl">{t("methodologies.subtitle")}</p>
        </div>
        {currentUser.id ? (
          <Button size="sm" onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4 mr-1" /> {t("methodologies.propose")}</Button>
        ) : (
          <Button size="sm" variant="outline" asChild>
            <Link to={`/login?redirect=${encodeURIComponent("/methodologies?nouvelle=1")}`}><Plus className="h-4 w-4 mr-1" /> {t("methodologies.propose")}</Link>
          </Button>
        )}
      </div>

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
          <Input className="w-[200px]" value={filters.audience} placeholder={t("methodologies.facets.audience")}
            aria-label={t("methodologies.facets.audience")}
            onChange={(e) => setFilters({ ...filters, audience: e.target.value })} />
        </div>
        {FACET_KINDS.map((kind) => (
          <div key={kind} className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium text-muted-foreground w-24">{t(`methodologies.facets.${kind}`)}</span>
            {facets.filter((f) => f.kind === kind).map((f) => {
              const on = filters.facets.some((v) => v.kind === kind && v.code === f.code);
              return (
                <button key={f.code} type="button" aria-pressed={on}
                  onClick={() => setFilters({ ...filters, facets: toggleFacet(filters.facets, { kind, code: f.code }) })}>
                  <Badge variant={on ? "default" : "outline"} className="cursor-pointer text-xs">{facetLabel(f, i18n.language)}</Badge>
                </button>
              );
            })}
          </div>
        ))}
        {filtered && (
          <Button variant="ghost" size="sm" onClick={() => setFilters(EMPTY_FILTERS)}>
            <X className="h-3.5 w-3.5 mr-1" /> {t("methodologies.clearFilters")}
          </Button>
        )}
      </div>

      {isLoading && <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>}
      {!isLoading && shown.length === 0 && (
        <p className="text-muted-foreground">{items.length === 0 ? t("methodologies.empty") : t("methodologies.noMatch")}</p>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((m) => <MethodologyCard key={m.id} item={m} facets={facets} />)}
      </div>

      <MethodologyEditDialog open={createOpen} onOpenChange={onCreateOpenChange} />
    </PageShell>
  );
}
