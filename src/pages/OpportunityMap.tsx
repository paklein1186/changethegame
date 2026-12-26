import { useTranslation } from "react-i18next";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CircleMarker, MapContainer, Marker, Polyline, Popup, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import { divIcon, LatLngBounds, point, type Map as LeafletMap } from "leaflet";
import "leaflet/dist/leaflet.css";
import { ArrowLeft, Loader2, MapPinned, RotateCcw, Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { PageShell } from "@/components/PageShell";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { HUB_RADIUS, bubbleRadius, spreadPoints } from "@/lib/mapLayout";
import { foldSearch } from "@/lib/searchText";
import { SearchableSelect } from "@/components/SearchableSelect";

type Scope = "me" | "guilds" | "all";
type Layer = "projects" | "resources";
type OpportunityMapRow = {
  match_id: string;
  direction: "you_can_help" | "help_for_you" | "platform";
  quest_id: string;
  quest_title: string;
  quest_territory_name: string | null;
  quest_latitude: number | null;
  quest_longitude: number | null;
  helper_type: "profile" | "guild" | "company";
  helper_id: string;
  helper_name: string | null;
  helper_territory_name: string | null;
  helper_latitude: number | null;
  helper_longitude: number | null;
  need_label: string;
  reason_fr: string | null;
  reason_en: string | null;
  score: number;
};
type MapNode = {
  key: string;
  name: string;
  kind: Layer;
  lat: number;
  lng: number;
  territory: string;
  url: string;
};
type MapLink = { id: string; from: MapNode; to: MapNode; need: string; reason: string | null; score: number; helperType: string; direction: string };
type HelperType = OpportunityMapRow["helper_type"];
const HELPER_TYPES: HelperType[] = ["profile", "guild", "company"];
// Paliers candidats ; seuls ceux qui filtrent vraiment (ni tout, ni rien) sont proposés, au plus trois.
const RELEVANCE_CANDIDATES = [55, 60, 65, 70, 75, 80, 85, 90, 95];
/** Pertinence en pourcentage, que la base la donne entre 0 et 1 ou entre 0 et 100. */
const percent = (score: number) => Math.round(score <= 1 ? score * 100 : score);
const helperTypeLabel: Record<string, string> = { profile: "Personne", guild: "Guilde", company: "Organisation" };
const directionLabel: Record<string, string> = { you_can_help: "Vous pouvez aider", help_for_you: "Aide pour vous", platform: "Réseau" };

const colors: Record<Layer, string> = {
  projects: "hsl(var(--primary))",
  resources: "hsl(var(--secondary-foreground))",
};
const validCoordinate = (value: number | null) => value !== null && Number.isFinite(Number(value));
// « Remote / Global » et autres lieux sans vraie position arrivent en 0,0 (au large du golfe de Guinée) : non localisés.
const located = (lat: number | null, lng: number | null) => validCoordinate(lat) && validCoordinate(lng) && !(Number(lat) === 0 && Number(lng) === 0);
const helperUrl = (row: OpportunityMapRow) => row.helper_type === "profile"
  ? `/users/${row.helper_id}`
  : row.helper_type === "guild" ? `/guilds/${row.helper_id}` : `/companies/${row.helper_id}`;

function ZoomWatcher({ onZoom }: { onZoom: (z: number) => void }): null {
  const map = useMapEvents({ zoomend: (e) => onZoom(e.target.getZoom()) });
  // Le cadrage initial (fitBounds) change le zoom avant que l'écouteur ne soit branché : on relit le zoom réel,
  // sinon l'écartement des points est calculé pour un autre zoom et ils se recouvrent.
  useEffect(() => { onZoom(map.getZoom()); }, [map, onZoom]);
  return null;
}

function FitOpportunityBounds({ nodes }: { nodes: MapNode[] }): null {
  const map = useMap();
  useEffect(() => {
    const timer = window.setTimeout(() => map.invalidateSize(), 100);
    if (nodes.length === 1) map.setView([nodes[0].lat, nodes[0].lng], 8);
    if (nodes.length > 1) map.fitBounds(new LatLngBounds(nodes.map((node) => [node.lat, node.lng])), { padding: [40, 40], maxZoom: 8 });
    return () => window.clearTimeout(timer);
  }, [nodes, map]);
  return null;
}

export default function OpportunityMap() {
  const { t } = useTranslation();
  const currentUser = useCurrentUser();
  const [scope, setScope] = useState<Scope>("me");
  const [direction, setDirection] = useState<"all" | "help_for_you" | "you_can_help">("all");
  const [layers, setLayers] = useState<Record<Layer, boolean>>({ projects: true, resources: true });
  const [helperTypes, setHelperTypes] = useState<HelperType[]>(HELPER_TYPES);
  const [need, setNeed] = useState("all");
  const [territory, setTerritory] = useState("all");
  const [minRelevance, setMinRelevance] = useState(0);
  const [search, setSearch] = useState("");
  const { data = [], isLoading, error } = useQuery<OpportunityMapRow[]>({
    queryKey: ["opportunity-map", currentUser.id, scope],
    enabled: !!currentUser.id,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("get_opportunity_map", { p_scope: scope });
      if (error) throw error;
      return (data ?? []) as OpportunityMapRow[];
    },
    staleTime: 60_000,
  });

  // Choix proposés par les filtres : tirés de toutes les données de la portée, pas seulement de ce qui est affiché.
  // Avec le nombre de rapprochements de chaque option, pour choisir sans essayer à l'aveugle.
  const needOptions = useMemo(() => {
    const counts = new Map<string, number>();
    data.forEach((r) => { if (r.need_label) counts.set(r.need_label, (counts.get(r.need_label) ?? 0) + 1); });
    return [...counts].map(([label, count]) => ({ value: label, label, count })).sort((a, b) => a.label.localeCompare(b.label));
  }, [data]);
  const territoryOptions = useMemo(() => {
    const counts = new Map<string, number>();
    data.forEach((r) => new Set([r.quest_territory_name, r.helper_territory_name].filter((v): v is string => !!v)).forEach((name) => counts.set(name, (counts.get(name) ?? 0) + 1)));
    return [...counts].map(([label, count]) => ({ value: label, label, count })).sort((a, b) => a.label.localeCompare(b.label));
  }, [data]);
  const relevanceSteps = useMemo(() => {
    const scores = data.map((r) => percent(Number(r.score) || 0));
    const useful = RELEVANCE_CANDIDATES
      .map((value) => ({ value, count: scores.filter((p) => p >= value).length }))
      .filter((s) => s.count > 0 && s.count < scores.length);
    if (useful.length <= 3) return useful;
    return [useful[0], useful[Math.floor(useful.length / 2)], useful[useful.length - 1]];
  }, [data]);
  // Changement de portée : un palier qui n'existe plus dans les nouvelles données est abandonné.
  useEffect(() => {
    if (minRelevance && !relevanceSteps.some((step) => step.value === minRelevance)) setMinRelevance(0);
  }, [relevanceSteps, minRelevance]);
  const filtersActive = helperTypes.length !== HELPER_TYPES.length || need !== "all" || territory !== "all" || minRelevance > 0 || search.trim() !== "";
  const resetFilters = () => { setHelperTypes(HELPER_TYPES); setNeed("all"); setTerritory("all"); setMinRelevance(0); setSearch(""); };
  const filteredRows = useMemo(() => {
    const q = foldSearch(search.trim());
    return data.filter((r) =>
      helperTypes.includes(r.helper_type)
      && (need === "all" || r.need_label === need)
      && (territory === "all" || r.quest_territory_name === territory || r.helper_territory_name === territory)
      && percent(Number(r.score) || 0) >= minRelevance
      && (!q || [r.quest_title, r.helper_name, r.need_label, r.reason_fr, r.reason_en, r.quest_territory_name, r.helper_territory_name].some((v) => foldSearch(v).includes(q))));
  }, [data, helperTypes, need, territory, minRelevance, search]);

  const { nodes, links, unlocated } = useMemo(() => {
    const nodes = new Map<string, MapNode>();
    const links: MapLink[] = [];
    for (const row of filteredRows) {
      let from: MapNode | undefined;
      let to: MapNode | undefined;
      if (located(row.quest_latitude, row.quest_longitude)) {
        from = {
          key: `quest:${row.quest_id}`,
          name: row.quest_title,
          kind: "projects",
          lat: Number(row.quest_latitude),
          lng: Number(row.quest_longitude),
          territory: row.quest_territory_name ?? "Territoire",
          url: `/quests/${row.quest_id}`,
        };
        nodes.set(from.key, from);
      }
      if (located(row.helper_latitude, row.helper_longitude)) {
        to = {
          key: `${row.helper_type}:${row.helper_id}`,
          name: row.helper_name ?? "Ressource",
          kind: "resources",
          lat: Number(row.helper_latitude),
          lng: Number(row.helper_longitude),
          territory: row.helper_territory_name ?? "Territoire",
          url: helperUrl(row),
        };
        nodes.set(to.key, to);
      }
      if (from && to) links.push({ id: row.match_id, from, to, need: row.need_label, reason: row.reason_fr ?? row.reason_en, score: Number(row.score) || 0, helperType: row.helper_type, direction: row.direction });
    }
    return { nodes: [...nodes.values()], links, unlocated: Math.max(0, filteredRows.length - links.length) };
  }, [filteredRows]);

  const dirLinks = useMemo(() => direction === "all" ? links : links.filter((l) => l.direction === direction), [links, direction]);
  const visibleNodes = useMemo(() => {
    const dirKeys = new Set(dirLinks.flatMap((l) => [l.from.key, l.to.key]));
    return nodes.filter((node) => layers[node.kind] && (direction === "all" || dirKeys.has(node.key)));
  }, [nodes, layers, direction, dirLinks]);
  const visibleKeys = new Set(visibleNodes.map((node) => node.key));
  const visibleLinks = dirLinks.filter((link) => visibleKeys.has(link.from.key) && visibleKeys.has(link.to.key));
  const [selectedLink, setSelectedLink] = useState<string | null>(null);
  const [leafletMap, setLeafletMap] = useState<LeafletMap | null>(null);
  const [zoom, setZoom] = useState(5);
  // Aucun point ne se superpose, à tous les zoom : les points trop proches à l'écran sont regroupés et
  // disposés en anneaux autour de leur centre ; au-delà de 8, le groupe devient une bulle avec un nombre
  // (lib/mapLayout). En zoomant, ils se séparent d'eux-mêmes.
  const layout = useMemo(() => {
    const pos = new Map<string, [number, number]>();
    const hubs: { key: string; center: [number, number]; members: string[]; collapsed: boolean }[] = [];
    const hidden = new Set<string>();
    if (!leafletMap) { visibleNodes.forEach((n) => pos.set(n.key, [n.lat, n.lng])); return { pos, hubs, hidden }; }
    const radiusOf = (n: MapNode) => (n.kind === "projects" ? 9 : 7) + 1; // + moitié du trait
    const spread = spreadPoints(visibleNodes.map((n) => {
      const p = leafletMap.project([n.lat, n.lng], zoom);
      return { key: n.key, x: p.x, y: p.y, r: radiusOf(n) };
    }), { gap: 4, maxSpread: 8 });
    const toLatLng = (x: number, y: number): [number, number] => { const ll = leafletMap.unproject([x, y], zoom); return [ll.lat, ll.lng]; };
    spread.pos.forEach(([x, y], key) => pos.set(key, toLatLng(x, y)));
    spread.groups.forEach((g) => {
      hubs.push({ key: g.keys.join("|"), center: toLatLng(g.x, g.y), members: g.keys, collapsed: g.collapsed });
      if (g.collapsed) g.keys.forEach((k) => hidden.add(k));
    });
    return { pos, hubs, hidden };
  }, [visibleNodes, leafletMap, zoom]);
  const at = (n: MapNode): [number, number] => layout.pos.get(n.key) ?? [n.lat, n.lng];
  // Clic sur une bulle ou un centre de groupe : cadrer sur les vrais emplacements de ses membres.
  const zoomInto = (members: string[], center: [number, number]) => {
    if (!leafletMap) return;
    const real = visibleNodes.filter((n) => members.includes(n.key));
    const bounds = new LatLngBounds(real.map((n) => [n.lat, n.lng] as [number, number]));
    // Toujours au moins deux crans de plus : sinon un groupe qui couvre déjà la vue ne se rapprocherait jamais.
    const spread = real.length > 1 && bounds.getNorthEast().distanceTo(bounds.getSouthWest()) > 50;
    const target = Math.min(16, Math.max(leafletMap.getZoom() + 2, spread ? leafletMap.getBoundsZoom(bounds, false, point(60, 60)) : 0));
    leafletMap.setView(spread ? bounds.getCenter() : center, target);
  };
  const bubbleIcon = (count: number) => {
    const size = Math.round(2 * bubbleRadius(count));
    return divIcon({
      className: "",
      iconSize: [size, size],
      html: `<span class="flex h-full w-full items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground shadow ring-2 ring-background">${count}</span>`,
    });
  };
  // Légende repliée par défaut sur petit écran : ouverte, elle cache la moitié de la carte.
  const [legendOpen] = useState(() => { try { return !window.matchMedia("(max-width: 640px)").matches; } catch { return true; } });
  const listedLinks = useMemo(() => [...visibleLinks].sort((a, b) => b.score - a.score), [visibleLinks]);
  const labels: [Layer, string][] = [["projects", "Projets"], ["resources", "Personnes et ressources"]];

  return <PageShell><div className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <Button variant="ghost" size="sm" asChild className="mb-2 -ml-2"><Link to="/"><ArrowLeft className="mr-1.5 h-4 w-4" /> Digest du jour</Link></Button>
        <h1 className="flex items-center gap-2 font-display text-2xl font-bold"><MapPinned className="h-7 w-7 text-primary" /> Carte des rapprochements</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">Vos vraies opportunités, placées au niveau de leurs territoires. Chaque trait relie un besoin de projet à une personne ou une ressource susceptible d’aider.</p>
      </div>
      <Button variant="outline" size="sm" asChild><Link to="/explore?tab=matchmaker"><Sparkles className="mr-1.5 h-4 w-4" /> Toutes les opportunités</Link></Button>
    </div>

    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3">
      <div className="inline-flex rounded-lg border border-border bg-background p-0.5" role="tablist" aria-label="Portée des rapprochements">
        {([["me", "Pour moi"], ["guilds", "Mes guildes"], ["all", "Partout"]] as [Scope, string][]).map(([value, label]) => <button key={value} type="button" role="tab" aria-selected={scope === value} onClick={() => setScope(value)} className={`rounded-md px-3 py-1.5 text-xs transition-colors ${scope === value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>{label}</button>)}
      </div>
      <div className="inline-flex rounded-lg border border-border bg-background p-0.5" role="tablist" aria-label="Sens du rapprochement">
        {([["all", "Tous"], ["help_for_you", "Aide vers moi"], ["you_can_help", "Je peux contribuer"]] as const).map(([value, label]) => <button key={value} type="button" role="tab" aria-selected={direction === value} onClick={() => setDirection(value)} className={`rounded-md px-3 py-1.5 text-xs transition-colors ${direction === value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>{label}</button>)}
      </div>
      <div className="flex flex-wrap gap-4">{labels.map(([key, label]) => <label key={key} className="flex items-center gap-2 text-sm"><Checkbox checked={layers[key]} onCheckedChange={(value) => setLayers((old) => ({ ...old, [key]: value === true }))} />{label}</label>)}</div>
      <p className="text-xs text-muted-foreground">{data.length} rapprochement{data.length > 1 ? "s" : ""} · {links.length} localisé{links.length > 1 ? "s" : ""}</p>
    </div>

    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3" role="group" aria-label={t("uiOpportunityMap.filters")}>
      <div className="inline-flex rounded-lg border border-border bg-background p-0.5" role="group" aria-label={t("uiOpportunityMap.whoHelps")}>
        {HELPER_TYPES.map((type) => {
          const on = helperTypes.includes(type);
          const label = t(type === "profile" ? "uiOpportunityMap.people" : type === "guild" ? "uiOpportunityMap.guilds" : "uiOpportunityMap.organisations");
          return <button key={type} type="button" aria-pressed={on} onClick={() => setHelperTypes((old) => on ? (old.length > 1 ? old.filter((x) => x !== type) : old) : [...old, type])} className={`rounded-md px-3 py-1.5 text-xs transition-colors ${on ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>{label}</button>;
        })}
      </div>
      {needOptions.length > 1 && <SearchableSelect value={need} onChange={setNeed} options={needOptions} allLabel={t("uiOpportunityMap.allNeeds")} searchPlaceholder={t("uiOpportunityMap.searchNeed")} emptyText={t("uiOpportunityMap.noOption")} className="max-w-[16rem]" />}
      {territoryOptions.length > 1 && <SearchableSelect value={territory} onChange={setTerritory} options={territoryOptions} allLabel={t("uiOpportunityMap.allTerritories")} searchPlaceholder={t("uiOpportunityMap.searchTerritory")} emptyText={t("uiOpportunityMap.noOption")} className="max-w-[14rem]" />}
{relevanceSteps.length > 0 && <Select value={String(minRelevance)} onValueChange={(v) => setMinRelevance(Number(v))}>
        <SelectTrigger className="h-8 w-auto gap-1 text-xs"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="0">{t("uiOpportunityMap.anyRelevance")}</SelectItem>{relevanceSteps.map((step) => <SelectItem key={step.value} value={String(step.value)}>{t("uiOpportunityMap.minRelevance", { value: step.value, count: step.count })}</SelectItem>)}</SelectContent>
      </Select>}
      <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("uiOpportunityMap.search")} aria-label={t("uiOpportunityMap.search")} className="h-8 min-w-[12rem] flex-1 text-xs sm:max-w-xs" />
      {filtersActive && <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={resetFilters}><RotateCcw className="mr-1 h-3.5 w-3.5" /> {t("uiOpportunityMap.reset")}</Button>}
      <p className="ml-auto text-xs text-muted-foreground">{t("uiOpportunityMap.shown", { shown: filteredRows.length, total: data.length })}</p>
    </div>

    {unlocated > 0 && <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">{unlocated} rapprochement{unlocated > 1 ? "s" : ""} sans territoire renseigné ne peuvent pas être tracés. Ajoutez un territoire aux quêtes et aux profils concernés pour compléter la carte.</p>}

    <div className="relative isolate h-[65vh] min-h-[480px] overflow-hidden rounded-2xl border border-border bg-card">
      {isLoading ? <div className="flex h-full items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
        : error ? <div className="flex h-full items-center justify-center p-6 text-center text-sm text-muted-foreground">La carte n’a pas pu être chargée. Réessayez dans un instant.</div>
        : visibleNodes.length === 0 && filtersActive ? <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center"><MapPinned className="h-8 w-8 text-muted-foreground" /><p className="max-w-md text-sm text-muted-foreground">{t("uiOpportunityMap.noMatch")}</p><Button size="sm" variant="outline" onClick={resetFilters}>{t("uiOpportunityMap.reset")}</Button></div>
        : visibleNodes.length === 0 ? <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center"><MapPinned className="h-8 w-8 text-muted-foreground" /><p className="max-w-md text-sm text-muted-foreground">Aucun rapprochement localisé dans cette vue. Complétez votre profil et les territoires de vos quêtes, ou consultez la vue « Partout ».</p><Button size="sm" variant="outline" onClick={() => setScope("all")}>Voir tous les rapprochements</Button></div>
        : <MapContainer ref={setLeafletMap} center={[46.6, 2.4]} zoom={5} style={{ height: "100%", width: "100%" }}>
          <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          <FitOpportunityBounds nodes={visibleNodes} />
          <ZoomWatcher onZoom={setZoom} />
          {layout.hubs.filter((h) => !h.collapsed).flatMap((h) => h.members.map((key) => <Polyline key={`spoke-${key}`} positions={[h.center, layout.pos.get(key) ?? h.center]} pathOptions={{ color: "hsl(var(--muted-foreground))", weight: 1, opacity: 0.5, dashArray: "2 3" }} />))}
          {layout.hubs.filter((h) => !h.collapsed).map((h) => <CircleMarker key={`hub-${h.key}`} center={h.center} radius={HUB_RADIUS} pathOptions={{ color: "hsl(var(--foreground))", fillColor: "hsl(var(--background))", fillOpacity: 1, weight: 1.5 }} eventHandlers={{ click: () => zoomInto(h.members, h.center) }}><Tooltip direction="top">{t("uiOpportunityMap.nearby", { count: h.members.length })}</Tooltip></CircleMarker>)}
          {visibleLinks.map((link) => <Polyline key={link.id} positions={[at(link.from), at(link.to)]} pathOptions={{ color: colors.projects, weight: selectedLink === link.id ? 5 : 1.5, opacity: selectedLink ? (selectedLink === link.id ? 1 : 0.15) : 0.4 }} eventHandlers={{ click: () => setSelectedLink(link.id) }} />)}
          {layout.hubs.filter((h) => h.collapsed).map((h) => <Marker key={`bubble-${h.key}`} position={h.center} icon={bubbleIcon(h.members.length)} eventHandlers={{ click: () => zoomInto(h.members, h.center) }} keyboard title={t("uiOpportunityMap.bubble", { count: h.members.length })}><Tooltip direction="top">{t("uiOpportunityMap.bubble", { count: h.members.length })}</Tooltip></Marker>)}
          {visibleNodes.filter((node) => !layout.hidden.has(node.key)).map((node) => {
            const related = links.filter((link) => link.from.key === node.key || link.to.key === node.key);
            return <CircleMarker key={node.key} center={at(node)} radius={node.kind === "projects" ? 9 : 7} pathOptions={{ color: colors[node.kind], fillColor: colors[node.kind], fillOpacity: 0.75, weight: 2 }}><Tooltip direction="top">{node.name}</Tooltip><Popup><div className="max-w-xs space-y-2"><strong>{node.name}</strong><p className="text-xs">{node.territory}</p>{related.slice(0, 2).map((link) => <p key={link.id} className="text-xs"><b>{link.need}</b>{link.reason ? ` — ${link.reason}` : ""}</p>)}<Button size="sm" asChild><Link to={node.url} className="!text-primary-foreground hover:!text-primary-foreground">Voir la fiche</Link></Button></div></Popup></CircleMarker>;
          })}
        </MapContainer>}
      {!isLoading && !error && visibleNodes.length > 0 && <details open={legendOpen} className="absolute bottom-3 left-3 z-[500] max-w-[calc(100%-1.5rem)] space-y-1 rounded-lg border border-border bg-background/90 px-3 py-2 text-xs shadow">
        <summary className="cursor-pointer font-semibold">Légende</summary>
        <p className="flex items-center gap-2"><span className="inline-block h-3 w-3 rounded-full" style={{ background: colors.projects }} /> Projet avec un besoin</p>
        <p className="flex items-center gap-2"><span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-muted-foreground bg-background" /> Personne, guilde ou ressource</p>
        <p className="flex items-center gap-2"><span className="inline-block h-0.5 w-4" style={{ background: colors.projects }} /> Rapprochement (plus foncé = plusieurs)</p>
        <p className="flex items-center gap-2"><span className="inline-block h-2 w-2 rounded-full border border-foreground bg-background" /> {t("uiOpportunityMap.legendGroup")}</p>
        <p className="flex items-center gap-2"><span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground">9</span> {t("uiOpportunityMap.legendBubble")}</p>
      </details>}
    </div>

    {listedLinks.length > 0 ? <section aria-label="Liste des connexions" className="rounded-xl border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-3">
        <h2 className="text-sm font-semibold">{t("uiOpportunityMap.connexions")}{listedLinks.length})</h2>
      </div>
      <div className="max-h-[480px] overflow-auto">
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-card text-left text-muted-foreground"><tr><th className="p-2">{t("uiOpportunityMap.projet")}</th><th className="p-2">{t("uiOpportunityMap.besoin")}</th><th className="p-2">Qui peut aider</th><th className="p-2">{t("uiOpportunityMap.pourquoi")}</th><th className="p-2 text-right">{t("uiOpportunityMap.pertinence")}</th></tr></thead>
          <tbody>
            {listedLinks.map((l) => <tr key={l.id} onMouseEnter={() => setSelectedLink(l.id)} onMouseLeave={() => setSelectedLink(null)} className={`border-t border-border align-top ${selectedLink === l.id ? "bg-primary/10" : "hover:bg-muted/40"}`}>
              <td className="p-2"><Link to={l.from.url} className="font-medium hover:text-primary">{l.from.name}</Link><p className="text-muted-foreground">{l.from.territory}</p></td>
              <td className="p-2 font-medium">{l.need}</td>
              <td className="p-2"><Link to={l.to.url} className="font-medium hover:text-primary">{l.to.name}</Link><p className="text-muted-foreground">{helperTypeLabel[l.helperType] ?? t("uiOpportunityMap.ressource")} · {l.to.territory}{l.from.territory === l.to.territory ? " (même territoire)" : ""}</p></td>
              <td className="p-2 text-muted-foreground"><span className="mr-1 rounded bg-muted px-1 py-0.5 text-[11px]">{directionLabel[l.direction] ?? l.direction}</span>{l.reason}</td>
              <td className="p-2 text-right font-semibold">{percent(l.score)}%</td>
            </tr>)}
          </tbody>
        </table>
      </div>
    </section> : null}
  </div></PageShell>;
}
