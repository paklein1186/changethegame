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
import { NeedsForMe } from "@/components/explore/NeedsForMe";
import { AddJobDialog } from "@/components/AddJobDialog";
import { contractLabelKey, isMissingFunction, structureNeedBearer, structureNeedPath } from "@/lib/structureNeeds";
import { CoResponderPicker, type PickedPerson } from "@/components/needs/CoResponderPicker";
import { needResponseErrorKey, needResponseHref, notifyNeedResponseInvitation } from "@/lib/needResponse";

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
    queryKey: ["explore-needs", scope, territory, category, query, limit, currentUser.id],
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
        <NeedsForMe userId={currentUser.id} onWiden={setScope} />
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
        {isFetching && !isLoading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label={t("needsExplore.loading")} />}
      </div>

      {!isLoading && (
        <p className="text-xs text-muted-foreground">{t("needsExplore.count", { count: total })}</p>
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
            {(territory || category || query) && (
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
function OfferHelpDialog({ need, onClose, onSent }: { need: NeedRow | null; onClose: () => void; onSent: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [team, setTeam] = useState<PickedPerson[]>([]);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [terms, setTerms] = useState<"free" | "CREDITS" | "FIAT">("free");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!need) return;
    // A draft prepared by Pi, if any: used once, then forgotten.
    let draft: { title?: string | null; message?: string | null; terms?: string | null; amount?: number | null } = {};
    try {
      const key = `pi-offer-draft:${need.need_id}`;
      draft = JSON.parse(sessionStorage.getItem(key) ?? "{}") ?? {};
      sessionStorage.removeItem(key);
    } catch { /* ignore */ }
    const draftTerms = ["free", "CREDITS", "FIAT"].includes(draft.terms ?? "") ? (draft.terms as "free" | "CREDITS" | "FIAT") : "free";
    setTitle((draft.title || t("needsExplore.offerDefaultTitle", { need: need.title })).slice(0, 160));
    setMessage((draft.message ?? "").slice(0, 2000));
    setTerms(draftTerms);
    setAmount(draftTerms !== "free" && Number(draft.amount) > 0 ? String(draft.amount) : "");
    setTeam([]);
  }, [need, t]);

  const send = async () => {
    if (!need || !title.trim()) return;
    setBusy(true);
    const value = Math.max(0, Number(amount) || 0);
    const { data, error } = await (supabase as any).rpc("propose_need_contribution", {
      p_need_id: need.need_id,
      p_title: title.trim(),
      p_description: message.trim() || null,
      p_currency: terms === "FIAT" ? "FIAT" : "CREDITS",
      p_requested_credits: terms === "CREDITS" ? value : 0,
      p_requested_fiat: terms === "FIAT" ? value : 0,
    });
    if (error) {
      setBusy(false);
      toast.error(t("needsExplore.offerFailed"), { description: error.message });
      return;
    }
    // Les co-répondants : une invitation chacun (la base vérifie que c'est bien la porteuse qui invite).
    let invited = 0;
    for (const person of team) {
      const { data: responderId, error: inviteError } = await (supabase as any).rpc("invite_need_coresponder", {
        p_proposal_id: data?.proposal_id, p_user_id: person.user_id,
      });
      if (inviteError) {
        const key = needResponseErrorKey(inviteError.message);
        toast.error(t("needResponse.inviteFailed", { name: person.name ?? "" }), { description: key ? t(`needResponse.errors.${key}`) : inviteError.message });
        continue;
      }
      invited += 1;
      if (typeof responderId === "string") notifyNeedResponseInvitation(responderId);
    }
    setBusy(false);
    if (data?.updated) toast.success(t("needsExplore.offerUpdated"));
    else if (data?.relayed_to_platform) toast.success(t("needsExplore.offerRelayed"));
    else toast.success(t("needsExplore.offerDone", { count: data?.notified ?? 0 }));
    if (invited > 0) toast.success(t("needResponse.teamInvited", { count: invited }));
    onSent();
    onClose();
    if (data?.proposal_id) navigate(needResponseHref(data.proposal_id));
  };

  return (
    <Dialog open={!!need} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("needsExplore.offerTitle")}</DialogTitle>
          <DialogDescription>
            {need && t("needsExplore.offerDesc", { need: need.title, quest: need.quest_title })}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="offer-title">{t("needsExplore.offerWhat")}</Label>
            <Input id="offer-title" value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="offer-message">{t("needsExplore.offerHow")}</Label>
            <Textarea id="offer-message" value={message} maxLength={2000} className="min-h-[96px] resize-none"
              placeholder={t("needsExplore.offerHowPlaceholder")} onChange={(e) => setMessage(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>{t("needsExplore.offerTerms")}</Label>
            <div className="flex flex-wrap gap-2">
              {(["free", "CREDITS", "FIAT"] as const).map((v) => (
                <Button key={v} type="button" size="sm" variant={terms === v ? "default" : "outline"} onClick={() => setTerms(v)}>
                  {t(`needsExplore.terms.${v}`)}
                </Button>
              ))}
            </div>
            {terms !== "free" && (
              <Input type="number" min={0} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)}
                placeholder={terms === "FIAT" ? t("needsExplore.amountEur") : t("needsExplore.amountCtg")} className="mt-2 w-48" />
            )}
          </div>
          <div className="space-y-1.5">
            <Label>{t("needResponse.together")}</Label>
            <p className="text-xs text-muted-foreground">{t("needResponse.togetherHint")}</p>
            <CoResponderPicker selected={team} disabled={busy}
              onAdd={(p) => setTeam((list) => (list.some((x) => x.user_id === p.user_id) || list.length >= 10 ? list : [...list, p]))}
              onRemove={(id) => setTeam((list) => list.filter((x) => x.user_id !== id))} />
          </div>
          <p className="text-xs text-muted-foreground">{t("needsExplore.offerWho")}</p>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>{t("needsExplore.cancel")}</Button>
          <Button onClick={send} disabled={busy || !title.trim()} className="gap-1.5">
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            {need?.my_proposal_pending ? t("needsExplore.offerUpdate") : t("needsExplore.offerSend")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
