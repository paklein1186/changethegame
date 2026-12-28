import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Loader2, FileText, MapPin, Sparkles, Radar, Copy, PauseCircle, PlayCircle, ChevronLeft, ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageShell } from "@/components/PageShell";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useAuth } from "@/hooks/useAuth";
import { useUserRoles } from "@/lib/admin";
import { HoldForPiSwitch } from "@/components/guild/HoldForPiSwitch";
import { useIsMobile } from "@/hooks/use-mobile";
import { TerritoryLabel } from "@/hooks/useTerritoryLabel";
import { toast } from "sonner";
import { parseDossier, porteurFor, questReady } from "@/lib/integration/format";
import {
  actorCompanyId, actorMatches, actorProjectIndexes, canValidateHolder, decideActor, decideCompany, decideOrganisation, decideProject,
  holderHasCompany, holderHasGuild, INVITE_ACTOR, NEW_COMPANY, NEW_GUILD, NEW_QUEST, orgOptions, projectMatches,
  type ActorMatch, type Holder, type OrgMatch, type ProjectDecision, type ProjectMatch,
} from "@/lib/integration/plan";
import { actorTargets, addsNeeds, applyIntegration, type IntegrationSelection } from "@/lib/integration/apply";
import { isWatchLimitError, watchFromDossier } from "@/lib/assistantWatch";
import { neighbours, nextToReview, orderDrafts, type DraftNavRow } from "@/lib/integration/navigation";
import { PAGE_FIELDS, pageChanges, pagePatch, proposedPage, type PageField, type PageValues } from "@/lib/integration/pageUpdate";
import { useDebounce } from "@/hooks/useDebounce";
import { EntityPicker, type PickedEntity } from "@/components/integration/EntityPicker";
import { PageUpdateBlock } from "@/components/integration/PageUpdateBlock";
import { reviewSummary } from "@/lib/integration/reviewSummary";

/** Éléments des lots suivants : signalés, jamais créés ici. */
const LATER_KEYS = ["savoir_faire", "cercles", "rencontres", "lieux", "invitations"] as const;

type State = "new" | "exist" | "claim" | "gap";
function StateBadge({ state }: { state: State }) {
  const { t } = useTranslation();
  const tone: Record<State, string> = {
    new: "border-primary/40 text-primary",
    exist: "border-accent/50 text-accent",
    claim: "border-secondary/50 text-secondary",
    gap: "border-dashed text-muted-foreground",
  };
  return <Badge variant="outline" className={`shrink-0 text-[11px] ${tone[state]}`}>{t(`integrationReview.state.${state}`)}</Badge>;
}

/** Aperçu d'une image proposée par l'assistant ; signale une adresse qui ne mène à aucune image. */
function ImagePreview({ url, className, onBroken }: { url: string; className: string; onBroken: (url: string) => void }) {
  return <img src={url} alt="" loading="lazy" referrerPolicy="no-referrer" className={className} onError={() => onBroken(url)} />;
}

function SourceLine({ source }: { source?: string }) {
 const { t } = useTranslation();
  if (!source) return null;
  return <p className="text-xs text-muted-foreground flex items-center gap-1 mt-1"><FileText className="h-3 w-3" />{t("integrationReview.source", { source })}</p>;
}

/** Les dossiers de la personne, sans leur contenu : de quoi passer de l'un à l'autre. */
function useDraftNav(userId: string | undefined) {
  return useQuery({
    queryKey: ["integration-drafts-nav", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("integration_drafts")
        .select("id, name:payload->organisation->>nom, updated_at, held_at").eq("user_id", userId);
      if (error) throw error;
      return orderDrafts((data ?? []) as DraftNavRow[]);
    },
  });
}

function DraftNavigator({ rows, currentId }: { rows: DraftNavRow[]; currentId: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { prev, next, index } = neighbours(rows, currentId);
  if (rows.length < 2 || index < 0) return null;
  return (
    <nav aria-label={t("integrationReview.nav.label")} className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card px-3 py-2">
      <Button size="sm" variant="ghost" onClick={() => prev && navigate(`/integrer/${prev}`)} aria-label={t("integrationReview.nav.prev")}>
        <ChevronLeft className="h-4 w-4" />
      </Button>
      <select
        aria-label={t("integrationReview.nav.choose")}
        value={currentId}
        onChange={(e) => navigate(`/integrer/${e.target.value}`)}
        className="min-w-0 flex-1 truncate rounded-md border border-input bg-background px-2 py-1.5 text-sm"
      >
        {rows.map((r, i) => (
          <option key={r.id} value={r.id}>
            {`${i + 1}. ${r.name || t("integrateNetwork.drafts.untitled")}${r.held_at ? ` (${t("integrateNetwork.drafts.held")})` : ""}`}
          </option>
        ))}
      </select>
      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{t("integrationReview.nav.position", { n: index + 1, total: rows.length })}</span>
      <Button size="sm" variant="ghost" onClick={() => next && navigate(`/integrer/${next}`)} aria-label={t("integrationReview.nav.next")}>
        <ChevronRight className="h-4 w-4" />
      </Button>
    </nav>
  );
}

/** Une page par dossier : changer de dossier repart d'un état neuf (choix, cases, mise en attente). */
export default function IntegrationReview() {
  const { draftId = "" } = useParams();
  return <DraftReview key={draftId} draftId={draftId} />;
}

function DraftReview({ draftId }: { draftId: string }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const me = useCurrentUser();
  // La session arrive avant le profil : attendre l'un ou l'autre faisait conclure au dossier introuvable
  // (requête désactivée, donc « pas en chargement ») le temps que le profil se charge.
  const { session } = useAuth();
  const userId = session?.user?.id ?? me.id;
  const isMobile = useIsMobile();
  const qc = useQueryClient();
  const { data: navRows = [] } = useDraftNav(userId);
  /** Après une décision : le dossier à traiter suivant, sinon `fallback`. */
  const goOn = (fallback: string) => {
    qc.invalidateQueries({ queryKey: ["integration-drafts-nav"] });
    qc.invalidateQueries({ queryKey: ["integration-drafts-mine"] });
    qc.invalidateQueries({ queryKey: ["home-pending-actions"] });
    const next = nextToReview(navRows, draftId);
    navigate(next ? `/integrer/${next}` : fallback);
    return next;
  };

  const { data: draft, isLoading } = useQuery({
    queryKey: ["integration-draft", draftId, userId],
    enabled: !!draftId && !!userId,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("integration_drafts")
        .select("id, assistant, payload, created_at, updated_at, expires_at, held_at").eq("id", draftId).maybeSingle();
      if (error) throw error;
      return data as { id: string; assistant: string | null; payload: Record<string, unknown>; updated_at: string; expires_at: string; held_at: string | null } | null;
    },
  });
  const parsed = useMemo(() => (draft ? parseDossier(draft.payload) : null), [draft]);
  const dossier = parsed?.ok ? parsed.dossier : null;
  const org = dossier?.organisation;

  const { data: matches = [], isSuccess: matchesReady } = useQuery({
    queryKey: ["integration-matches", org?.nom, org?.site],
    enabled: !!org,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("find_integration_matches", { p_name: org!.nom, p_website: org!.site ?? null });
      if (error) throw error;
      return (data ?? []) as OrgMatch[];
    },
  });

  // Projets qui existent déjà comme quête ou comme guilde : rattachés plutôt que recréés. La recherche suit les
  // titres tels que la personne les corrige (revérifiée 600 ms après la dernière frappe).
  const [selection, setSelection] = useState<IntegrationSelection | null>(null);
  const liveTitles = (dossier?.quetes ?? []).map((q, qi) => selection?.quests[qi]?.title.trim() || q.titre).join("\n");
  const settledTitles = useDebounce(liveTitles, 600);
  const titles = dossier?.quetes.length ? (settledTitles || liveTitles).split("\n") : [];
  const { data: projectFound = [], isSuccess: projectsReady, isPlaceholderData: projectsStale } = useQuery({
    queryKey: ["integration-project-matches", titles],
    enabled: titles.length > 0,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("find_integration_project_matches", { p_titles: titles });
      if (error) throw error;
      return (data ?? []) as ProjectMatch[];
    },
  });

  // Acteurs extérieurs et organisation porteuse : guildes et organisations de même nom (le dernier nom est l'organisation).
  const actorNames = [...(dossier?.acteurs ?? []).map((a) => a.nom), ...(org ? [org.nom] : [])];
  const { data: actorFound = [], isSuccess: actorsReady } = useQuery({
    queryKey: ["integration-actor-matches", actorNames],
    enabled: actorNames.length > 0,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("find_integration_actor_matches", { p_names: actorNames });
      if (error) throw error;
      return (data ?? []) as ActorMatch[];
    },
  });

  const wanted = org?.territoire;
  const { data: territory = null } = useQuery({
    queryKey: ["integration-territory", wanted?.code, wanted?.nom],
    enabled: !!wanted && !!(wanted.code || wanted.nom),
    queryFn: async () => {
      const cols = "id, name, name_i18n, level, official_code";
      if (wanted!.code) {
        const { data } = await supabase.from("territories").select(cols).eq("official_code", wanted!.code.toUpperCase()).eq("is_deleted", false).limit(1);
        if (data?.length) return data[0] as any;
      }
      if (!wanted!.nom) return null;
      const { data } = await supabase.from("territories").select(cols)
        .ilike("name", wanted!.nom.replace(/[\\%_]/g, (c) => `\\${c}`)).eq("is_deleted", false).limit(2);
      return data?.length === 1 ? (data[0] as any) : null;
    },
  });

  // Noms des thèmes proposés (topics.slug) ; un slug inconnu du catalogue n'est pas repris.
  const allThemes = dossier ? [...new Set([...(dossier.organisation.thematiques ?? []), ...dossier.quetes.flatMap((q) => q.thematiques ?? [])])] : [];
  const { data: themeRows = [] } = useQuery({
    queryKey: ["integration-themes", allThemes],
    enabled: allThemes.length > 0,
    queryFn: async () => {
      const { data } = await supabase.from("topics").select("slug, name").in("slug", allThemes).eq("is_deleted", false);
      return (data ?? []) as { slug: string; name: string }[];
    },
  });
  const themeName = (slug: string) => themeRows.find((r) => r.slug === slug)?.name ?? slug;

  const [choice, setChoice] = useState<string | undefined>(undefined);
  const [projectChoice, setProjectChoice] = useState<Record<number, string>>({});
  const [actorChoice, setActorChoice] = useState<Record<number, string>>({});
  const [companyChoice, setCompanyChoice] = useState<string | undefined>(undefined);
  // Fiches choisies par la personne avec « Choisir une autre fiche », ajoutées à celles trouvées.
  const [pickedGuilds, setPickedGuilds] = useState<OrgMatch[]>([]);
  const [pickedCompanies, setPickedCompanies] = useState<ActorMatch[]>([]);
  const [pickedProjects, setPickedProjects] = useState<ProjectMatch[]>([]);
  const [pickedActors, setPickedActors] = useState<ActorMatch[]>([]);
  // Champs de la fiche existante cochés ou décochés par la personne (sinon : ceux qui comblent un vide).
  const [pagePicks, setPagePicks] = useState<{ guild: Partial<Record<PageField, boolean>>; company: Partial<Record<PageField, boolean>> }>({ guild: {}, company: {} });
  const [held, setHeld] = useState<boolean | null>(null);
  const [running, setRunning] = useState<{ done: number; total: number } | null>(null);
  // Décision de PA (2026-12-12) : après validation, préparer la veille que l'assistant de la personne fera tourner.
  const [prepareWatch, setPrepareWatch] = useState(true);
  // Fiches à reprendre (admins de la plateforme) : préchoisi quand l'assistant l'a demandé (`a_reprendre`).
  const { isAdmin: platformAdmin } = useUserRoles(userId || undefined);
  const [holdChoice, setHoldChoice] = useState<boolean | null>(null);
  // Images dont l'adresse ne mène à rien : jamais reprises.
  const [broken, setBroken] = useState<Set<string>>(() => new Set());
  const markBroken = (url: string) => setBroken((prev) => (prev.has(url) ? prev : new Set(prev).add(url)));

  useEffect(() => {
    if (!dossier || selection) return;
    setSelection({
      presentation: !!dossier.organisation.presentation,
      logo: !!dossier.organisation.logo,
      socials: !!dossier.organisation.reseaux,
      themes: true,
      territory: true,
      holder: porteurFor(dossier.organisation),
      // Une quête se coche seulement si elle a un objectif ; un lieu reste décoché : ce n'est pas une mission.
      quests: dossier.quetes.map((q) => ({
        on: questReady(q) || q.forme === "collectif", visible: true, image: !!q.image, title: q.titre, description: q.description ?? "",
        needs: q.besoins.map(() => true), form: q.forme, objective: q.objectif ?? "",
      })),
      actors: dossier.acteurs.map((a, ai) => ({
        on: true, link: null as { entity_type: "GUILD" | "COMPANY"; id: string } | null,
        projects: actorProjectIndexes(a.projets, dossier.quetes.map((q) => q.titre)), newId: actorCompanyId(draftId, ai),
      })),
    });
  }, [dossier, selection]);

  const holder: Holder = selection?.holder ?? "guilde";
  const withGuild = holderHasGuild(holder);
  const withCompany = holderHasCompany(holder);
  const holderIdx = actorNames.length - 1;
  const holderCompanies = [...actorFound.filter((m) => m.idx === holderIdx && m.entity_type === "COMPANY"), ...pickedCompanies]
    .filter((m, i, all) => all.findIndex((x) => x.id === m.id) === i);
  const companyDecision = decideCompany(holderCompanies, companyChoice);
  const orgMatches = [...matches, ...pickedGuilds.filter((p) => !matches.some((m) => m.id === p.id))];
  const decision = decideOrganisation(orgMatches, choice);
  const allActorFound = [...actorFound, ...pickedActors];
  const ownGuildId = !withGuild || decision.kind === "create" ? undefined : decision.guild.id;
  const projects = (dossier?.quetes ?? []).map((_, qi) => {
    const found = projectMatches([...projectFound, ...pickedProjects.filter((p) => !projectFound.some((m) => m.idx === p.idx && m.id === p.id))], qi, ownGuildId);
    return { found, decision: decideProject(found, projectChoice[qi]) };
  });
  // « Mettre à jour la fiche » : ce que la guilde ou l'organisation existantes affichent aujourd'hui.
  const linkedGuildId = withGuild && decision.kind === "link" ? decision.guild.id : null;
  const linkedCompanyId = withCompany && companyDecision.kind === "link" ? companyDecision.company.id : null;
  const { data: guildPage, isLoading: guildPageLoading } = useQuery({
    queryKey: ["integration-page", "guilds", linkedGuildId],
    enabled: !!linkedGuildId,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("guilds").select(PAGE_FIELDS.join(", ")).eq("id", linkedGuildId).maybeSingle();
      if (error) throw error;
      return (data ?? {}) as PageValues;
    },
  });
  const { data: companyPage, isLoading: companyPageLoading } = useQuery({
    queryKey: ["integration-page", "companies", linkedCompanyId],
    enabled: !!linkedCompanyId,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("companies").select(PAGE_FIELDS.join(", ")).eq("id", linkedCompanyId).maybeSingle();
      if (error) throw error;
      return (data ?? {}) as PageValues;
    },
  });
  const proposed = org ? proposedPage(org, !!org.logo && broken.has(org.logo.url)) : {};
  const guildChanges = linkedGuildId && guildPage ? pageChanges(guildPage, proposed) : [];
  const companyChanges = linkedCompanyId && companyPage ? pageChanges(companyPage, proposed) : [];
  const pageUpdates = {
    guild: linkedGuildId ? pagePatch(guildChanges, pagePicks.guild) : undefined,
    company: linkedCompanyId ? pagePatch(companyChanges, pagePicks.company) : undefined,
  };
  const updatedFields = Object.keys(pageUpdates.guild ?? {}).length + Object.keys(pageUpdates.company ?? {}).length;
  /** Quelque chose du porteur est créé ici : la présentation, le logo et les réseaux se reprennent à la création. */
  const creatingHolder = (withGuild && decision.kind === "create") || (withCompany && companyDecision.kind === "create");
  const linkOf = (d: ProjectDecision) => (d.kind === "create" ? null : { kind: d.match.kind, id: d.match.id, i_am_admin: d.match.i_am_admin });
  /** La sélection telle qu'elle sera appliquée, avec le rattachement choisi pour chaque projet. */
  const applied = selection && {
    ...selection,
    logo: !!selection.logo && !!org?.logo && !broken.has(org.logo.url),
    quests: selection.quests.map((q, qi) => {
      const img = dossier?.quetes[qi]?.image?.url;
      return { ...q, image: !!q.image && !!img && !broken.has(img), link: projects[qi] ? linkOf(projects[qi].decision) : null };
    }),
    actors: (selection.actors ?? []).map((a, ai) => {
      const d = decideActor(allActorFound, ai, actorChoice[ai]);
      return {
        ...a,
        link: d.kind === "link" ? { entity_type: d.match.entity_type, id: d.match.id } : null,
        distinct: d.kind === "invite" && actorMatches(allActorFound, ai).length > 0,
      };
    }),
    pageUpdates,
  };
  /** Une quête cochée et créée ici doit avoir un objectif : c'est une mission, pas une activité ou un lieu. */
  const missingObjective = !!applied?.quests.some((q) => q.on && !q.link && (q.form ?? "quete") === "quete" && !q.objective?.trim());
  // Les fiches existantes doivent être connues avant de valider : sinon chaque choix vaut « créer », et une relance
  // trop rapide a recréé en double une guilde et deux acteurs du dossier Territory Lab (2026-12-15).
  const lookupsReady = (!org || matchesReady)
    && (titles.length === 0 || (projectsReady && !projectsStale && settledTitles === liveTitles))
    && (actorNames.length === 0 || actorsReady)
    && !(linkedGuildId && guildPageLoading) && !(linkedCompanyId && companyPageLoading);
  const validable = canValidateHolder(holder, decision, companyDecision) && !missingObjective && lookupsReady;
  const orgChoices = orgOptions(orgMatches);
  const hasSameGuild = orgMatches.some((m) => m.same);
  const later = dossier ? LATER_KEYS.filter((k) => Array.isArray((dossier as any)[k]) && (dossier as any)[k].length) : [];
  const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(i18n.language, { day: "numeric", month: "long", year: "numeric" });

  const setQuest = (qi: number, patch: Partial<IntegrationSelection["quests"][number]>) =>
    setSelection((s) => s && { ...s, quests: s.quests.map((q, i) => (i === qi ? { ...q, ...patch } : q)) });

  const holdForPi = platformAdmin && (holdChoice ?? !!dossier?.a_reprendre);
  const validate = async () => {
    if (!dossier || !applied || !draft || !parsed?.ok || !validable) return;
    setRunning({ done: 0, total: 1 });
    try {
      const { guildId, companyId, questIds, heldFailed } = await applyIntegration({
        client: supabase as any, userId, draftId: draft.id, rawPayload: draft.payload, dossier,
        progress: parsed.progress, decision: decision as any, company: companyDecision as any, territoryId: territory?.id ?? null, selection: applied,
        holdForPi,
        onStep: (done, total) => setRunning({ done, total }),
      });
      if (heldFailed.length) toast.error(t("stewardship.holdFailed"), { description: t(`stewardship.errors.${heldFailed[0]}`) });
      const created = guildId ? `/guilds/${guildId}` : `/companies/${companyId}`;
      const hasNext = !!nextToReview(navRows, draftId);
      toast.success(t("integrationReview.done"), hasNext
        ? { action: { label: t(guildId ? "integrationReview.nav.openGuild" : "integrationReview.nav.openCompany"), onClick: () => navigate(created) }, duration: 12000 }
        : undefined);
      if (prepareWatch) {
        const watch = { ...watchFromDossier(dossier, guildId, questIds), user_id: userId };
        let { error: watchError } = await (supabase as any).from("assistant_watches").insert(watch);
        // Déjà 3 veilles actives : celle-ci est préparée en pause, à reprendre à la place d'une autre.
        const paused = !!watchError && isWatchLimitError(watchError);
        if (paused) ({ error: watchError } = await (supabase as any).from("assistant_watches").insert({ ...watch, active: false }));
        if (watchError) toast.error(t("integrationReview.watch.failed"), { description: watchError.message });
        else toast.success(t(paused ? "integrationReview.watch.readyPaused" : "integrationReview.watch.ready"), {
          action: { label: t("integrationReview.watch.install"), onClick: () => navigate("/work?tab=assistant") },
          duration: 12000,
        });
      }
      goOn(created);
    } catch (e: any) {
      // Le plafond quotidien de fiches d'acteurs (comptes non admins) : un message clair plutôt que le texte de la base.
      const dailyCap = /Trente fiches par jour|Thirty organisations a day/i.test(String(e?.message ?? ""));
      toast.error(t("integrationReview.failed"), { description: dailyCap ? t("integrationReview.actorDailyCap") : e?.message });
      setRunning(null);
      // Ce qui a été créé avant l'échec est enregistré dans le dossier : la page le relit pour la prochaine tentative.
      qc.invalidateQueries({ queryKey: ["integration-draft", draftId] });
    }
  };

  // Mettre en attente : le dossier quitte « À traiter » sur la home et reste dans la liste de /integrer.
  const isHeld = held ?? !!draft?.held_at;
  const toggleHold = async () => {
    const next = !isHeld;
    const { data, error } = await (supabase as any).from("integration_drafts")
      .update({ held_at: next ? new Date().toISOString() : null }).eq("id", draftId).select("id");
    if (error || !data?.length) { toast.error(t("integrationReview.failed"), { description: error?.message }); return; }
    setHeld(next);
    toast.success(t(next ? "integrationReview.held" : "integrationReview.resumed"));
    if (next) goOn("/integrer");
  };

  const remove = async () => {
    const { error } = await (supabase as any).from("integration_drafts").delete().eq("id", draftId);
    if (error) { toast.error(t("integrationReview.failed")); return; }
    toast.success(t("integrationReview.deleted"));
    goOn("/integrer");
  };

  if (!userId || isLoading || (draft && dossier && !selection)) {
    return <PageShell><div className="flex justify-center py-24"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div></PageShell>;
  }
  if (!draft) {
    return (
      <PageShell>
        <div className="max-w-xl mx-auto py-16 text-center space-y-3">
          <h1 className="font-display text-2xl font-semibold">{t("integrationReview.notFoundTitle")}</h1>
          <p className="text-muted-foreground">{t("integrationReview.notFound")}</p>
          {session?.user?.email && (
            <p className="text-sm text-muted-foreground">{t("integrationReview.signedInAs", { email: session.user.email })}</p>
          )}
          <Button asChild variant="outline"><Link to="/integrer">{t("integrationReview.myDrafts")}</Link></Button>
        </div>
      </PageShell>
    );
  }
  if (!parsed?.ok || !dossier || !org || !selection) {
    return (
      <PageShell>
        <div className="max-w-xl mx-auto py-16 space-y-3">
          <h1 className="font-display text-2xl font-semibold">{t("integrationReview.invalidTitle")}</h1>
          <p className="text-muted-foreground">{t("integrationReview.invalid")}</p>
          <ul className="list-disc pl-5 text-sm text-muted-foreground">{(parsed && parsed.ok === false ? parsed.problems : ([] as string[])).slice(0, 10).map((p: string) => <li key={p}>{p}</li>)}</ul>
        </div>
      </PageShell>
    );
  }

  const chosen = (applied ?? selection).quests.filter((q) => q.on);
  const selectedLinks = chosen.filter((q) => !!q.link).length;
  const selectedNeeds = chosen.reduce((n, q) => n + (addsNeeds(q) ? q.needs.filter(Boolean).length : 0), 0);
  const chosenActors = (applied?.actors ?? []).filter((a) => a.on);
  const summary = reviewSummary(t, {
    guilds: (withGuild && decision.kind === "create" ? 1 : 0) + chosen.filter((q) => !q.link && (q.form ?? "quete") !== "quete").length,
    companies: withCompany && companyDecision.kind === "create" ? 1 : 0,
    quests: chosen.filter((q) => !q.link && (q.form ?? "quete") === "quete").length,
    needs: selectedNeeds,
    actorPages: chosenActors.filter((a) => !a.link).length,
    linkedProjects: selectedLinks,
    linkedActors: chosenActors.filter((a) => a.link && applied && actorTargets(applied, a).length).length,
  });
  const setActor = (ai: number, patch: Partial<NonNullable<IntegrationSelection["actors"]>[number]>) =>
    setSelection((s) => s && { ...s, actors: (s.actors ?? []).map((a, i) => (i === ai ? { ...a, ...patch } : a)) });

  return (
    <PageShell>
      <div className="max-w-3xl mx-auto space-y-6 pb-44 md:pb-28">
        <DraftNavigator rows={navRows} currentId={draftId} />
        <header className="space-y-2">
          <p className="text-sm text-primary font-medium flex items-center gap-1.5"><Sparkles className="h-4 w-4" />{t("integrationReview.kicker")}</p>
          <h1 className="font-display text-3xl font-semibold leading-tight">{t("integrationReview.title", { name: org.nom })}</h1>
          <p className="text-muted-foreground">
            {t("integrationReview.preparedBy", { assistant: draft.assistant || t("integrationReview.anAssistant"), date: fmtDate(draft.updated_at) })}{" "}
            {t("integrationReview.nothingYet")}
          </p>
          <p className="text-xs text-muted-foreground">{t("integrationReview.expires", { date: fmtDate(draft.expires_at) })}</p>
        </header>

        {/* Le porteur : guilde, organisation ou les deux (décision de PA du 2026-12-12) */}
        <section className="rounded-2xl border border-border bg-card p-5 space-y-3">
          <h2 className="font-display text-lg font-semibold">{t("integrationReview.holder.title")}</h2>
          <div className="grid gap-2 sm:grid-cols-3" role="radiogroup">
            {(["guilde", "organisation", "les_deux"] as Holder[]).map((h) => (
              <label key={h} className={`flex cursor-pointer flex-col gap-1 rounded-xl border p-3 ${holder === h ? "border-primary bg-primary/5" : "border-border"}`}>
                <span className="flex items-center gap-2 text-sm font-medium">
                  <input type="radio" name="holder" className="accent-[hsl(var(--primary))]" checked={holder === h} onChange={() => setSelection({ ...selection, holder: h })} />
                  {t(`integrationReview.holder.${h}`)}
                </span>
                <span className="text-xs text-muted-foreground">{t(`integrationReview.holder.${h}Hint`)}</span>
              </label>
            ))}
          </div>
          {withCompany && companyDecision.kind !== "create" && (
            <p className="text-sm">
              {t(companyDecision.kind === "link" ? "integrationReview.holder.companyExists" : "integrationReview.holder.companyAskAdmins")}{" "}
              <Link className="text-primary underline" to={`/companies/${companyDecision.company.id}`} target="_blank">{t("integrationReview.holder.openCompany")}</Link>
            </p>
          )}
          {withCompany && holderCompanies.length > 0 && (
            <fieldset className="rounded-xl bg-muted/40 p-3 space-y-2">
              <legend className="text-sm font-medium px-1">{t("integrationReview.holder.companyChoice")}</legend>
              {[...holderCompanies.map((m) => ({ id: m.id, label: m.name })), { id: NEW_COMPANY, label: t("integrationReview.holder.notSameCompany") }].map((o) => (
                <label key={o.id} className="flex items-center gap-2 text-sm cursor-pointer min-h-[32px]">
                  <input type="radio" name="company-choice" className="accent-[hsl(var(--primary))]"
                    checked={(companyDecision.kind === "create" ? NEW_COMPANY : companyDecision.company.id) === o.id} onChange={() => setCompanyChoice(o.id)} />
                  {o.label}
                </label>
              ))}
            </fieldset>
          )}
          {withCompany && (
            <EntityPicker kinds={["company"]} excludeIds={holderCompanies.map((m) => m.id)}
              label={holderCompanies.length ? t("integrationReview.pick.other") : t("integrationReview.pick.existsCompany")}
              onPick={(e) => {
                setPickedCompanies((p) => [...p, { idx: holderIdx, entity_type: "COMPANY", id: e.id, name: e.name, i_am_admin: e.i_am_admin }]);
                setCompanyChoice(e.id);
              }} />
          )}
          {linkedCompanyId && (
            <PageUpdateBlock changes={companyChanges} picked={pagePicks.company} loading={companyPageLoading}
              onToggle={(field, on) => setPagePicks((p) => ({ ...p, company: { ...p.company, [field]: on } }))} />
          )}
        </section>

        {/* L'organisation */}
        <section className="rounded-2xl border border-border bg-card p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs text-muted-foreground">{t(`integrationReview.orgType.${org.type}`)}</p>
              <h2 className="font-display text-lg font-semibold">{!withGuild || decision.kind === "create" ? org.nom : decision.guild.name}</h2>
              {org.site && <p className="text-sm text-muted-foreground break-all">{org.site}</p>}
            </div>
            {withGuild && <StateBadge state={decision.kind === "create" ? "new" : decision.kind === "claim" ? "claim" : "exist"} />}
          </div>
          {withGuild && decision.kind === "link" && <p className="text-sm">{t("integrationReview.org.link")}</p>}
          {withGuild && decision.kind === "claim" && (
            <p className="text-sm">{t("integrationReview.org.claim")} <Link className="text-primary underline" to={`/guilds/${decision.guild.id}`}>{t("integrationReview.org.openGuild")}</Link></p>
          )}
          {withGuild && decision.kind === "ask_admins" && (
            <p className="text-sm">{t("integrationReview.org.askAdmins")} <Link className="text-primary underline" to={`/guilds/${decision.guild.id}`}>{t("integrationReview.org.openGuild")}</Link></p>
          )}
          {withGuild && orgChoices.length > 0 && (
            <fieldset className="rounded-xl bg-muted/40 p-3 space-y-2">
              <legend className="text-sm font-medium px-1">{t(hasSameGuild ? "integrationReview.org.sameTitle" : "integrationReview.org.closeTitle")}</legend>
              {[...orgChoices.map((m) => ({ id: m.id, label: m.town ? `${m.name} · ${m.town}` : m.name })),
                { id: NEW_GUILD, label: t(hasSameGuild ? "integrationReview.org.notSame" : "integrationReview.org.createNew") }].map((o) => (
                <label key={o.id} className="flex items-center gap-2 text-sm cursor-pointer min-h-[32px]">
                  <input type="radio" name="org-choice" className="accent-[hsl(var(--primary))]"
                    checked={(decision.kind === "create" ? NEW_GUILD : decision.guild.id) === o.id} onChange={() => setChoice(o.id)} />
                  <span className="flex-1">{o.label}</span>
                  {o.id !== NEW_GUILD && <Link className="text-xs text-primary underline" to={`/guilds/${o.id}`} target="_blank">{t("integrationReview.project.open")}</Link>}
                </label>
              ))}
            </fieldset>
          )}
          {withGuild && (
            <EntityPicker kinds={["guild"]} excludeIds={orgChoices.map((m) => m.id)}
              label={orgChoices.length ? t("integrationReview.pick.other") : t("integrationReview.pick.existsGuild")}
              onPick={(e) => {
                setPickedGuilds((p) => [...p, { id: e.id, name: e.name, website_url: null, town: e.detail, same: false, i_am_admin: e.i_am_admin, claimable: e.claimable }]);
                setChoice(e.id);
              }} />
          )}
          {linkedGuildId && (
            <PageUpdateBlock changes={guildChanges} picked={pagePicks.guild} loading={guildPageLoading}
              onToggle={(field, on) => setPagePicks((p) => ({ ...p, guild: { ...p.guild, [field]: on } }))} />
          )}
          {creatingHolder && org.presentation && (
            <label className="flex items-start gap-3 rounded-xl border border-border p-3 cursor-pointer">
              <Checkbox checked={selection.presentation} onCheckedChange={(v) => setSelection({ ...selection, presentation: v === true })} className="mt-0.5" />
              <span className="min-w-0">
                <span className="text-sm font-medium">{t("integrationReview.org.presentation")}</span>
                <span className="block text-sm text-muted-foreground whitespace-pre-line mt-1">{org.presentation.texte}</span>
                <SourceLine source={org.presentation.source} />
              </span>
            </label>
          )}
          {creatingHolder && org.logo && (
            <label className="flex items-center gap-3 rounded-xl border border-border p-3 cursor-pointer">
              <Checkbox checked={!!selection.logo && !broken.has(org.logo.url)} disabled={broken.has(org.logo.url)}
                onCheckedChange={(v) => setSelection({ ...selection, logo: v === true })} />
              {!broken.has(org.logo.url) && (
                <ImagePreview url={org.logo.url} onBroken={markBroken} className="h-12 w-12 shrink-0 rounded-lg border border-border bg-background object-contain" />
              )}
              <span className="min-w-0">
                <span className="text-sm font-medium">{t("integrationReview.org.logo")}</span>
                {broken.has(org.logo.url) && <span className="block text-xs text-destructive">{t("integrationReview.imageBroken")}</span>}
                <SourceLine source={org.logo.source} />
              </span>
            </label>
          )}
          {creatingHolder && org.reseaux && (org.reseaux.linkedin || org.reseaux.instagram || org.reseaux.x) && (
            <label className="flex items-start gap-3 rounded-xl border border-border p-3 cursor-pointer">
              <Checkbox checked={!!selection.socials} onCheckedChange={(v) => setSelection({ ...selection, socials: v === true })} className="mt-0.5" />
              <span className="min-w-0">
                <span className="text-sm font-medium">{t("integrationReview.org.socials")}</span>
                {[org.reseaux.linkedin, org.reseaux.instagram, org.reseaux.x].filter(Boolean).map((u) => (
                  <span key={u} className="block text-xs text-muted-foreground break-all">{u}</span>
                ))}
                <SourceLine source={org.reseaux.source} />
              </span>
            </label>
          )}
          {allThemes.length > 0 && (
            <label className="flex items-start gap-3 rounded-xl border border-border p-3 cursor-pointer">
              <Checkbox checked={!!selection.themes} onCheckedChange={(v) => setSelection({ ...selection, themes: v === true })} className="mt-0.5" />
              <span className="min-w-0 space-y-1">
                <span className="block text-sm font-medium">{t("integrationReview.themes.title")}</span>
                <span className="block text-xs text-muted-foreground">{t("integrationReview.themes.hint")}</span>
                {(org.thematiques ?? []).length > 0 && (
                  <span className="flex flex-wrap gap-1">{org.thematiques.map((s) => <Badge key={s} variant="outline" className="text-[11px]">{themeName(s)}</Badge>)}</span>
                )}
              </span>
            </label>
          )}
          {wanted && (wanted.nom || wanted.code) && (
            territory ? (
              <label className="flex items-center gap-3 text-sm cursor-pointer">
                <Checkbox checked={selection.territory} onCheckedChange={(v) => setSelection({ ...selection, territory: v === true })} />
                <MapPin className="h-4 w-4 text-muted-foreground" />
                <span className="flex-1">{t("integrationReview.territory.link")} <strong><TerritoryLabel territory={territory} /></strong></span>
                <StateBadge state="exist" />
              </label>
            ) : (
              <p className="flex items-center gap-3 text-sm text-muted-foreground">
                <MapPin className="h-4 w-4" />
                <span className="flex-1">{t("integrationReview.territory.notFound", { name: wanted.nom || wanted.code })}</span>
                <StateBadge state="gap" />
              </p>
            )
          )}
        </section>

        {/* Les quêtes */}
        <section className="space-y-3">
          <h2 className="font-display text-xl font-semibold">{t("integrationReview.quests.title", { count: dossier.quetes.length })}</h2>
          {dossier.quetes.length === 0 && <p className="text-sm text-muted-foreground">{t("integrationReview.quests.none")}</p>}
          {dossier.quetes.map((q, qi) => {
            const c = selection.quests[qi];
            const { found, decision: pd } = projects[qi];
            const linked = pd.kind !== "create";
            const needsOn = c.on && addsNeeds({ ...c, link: linkOf(pd) });
            const form = c.form ?? "quete";
            const noObjective = c.on && !linked && form === "quete" && !c.objective?.trim();
            return (
              <article key={qi} className={`rounded-2xl border bg-card p-4 space-y-3 ${c.on ? "border-border" : "border-dashed border-border opacity-60"}`}>
                <div className="flex items-start gap-3">
                  <Checkbox checked={c.on} onCheckedChange={(v) => setQuest(qi, { on: v === true })} className="mt-2" aria-label={t("integrationReview.quests.include")} />
                  <div className="flex-1 min-w-0 space-y-2">
                    <Input id={`quest-${qi}-title`} value={c.title} onChange={(e) => setQuest(qi, { title: e.target.value })} disabled={!c.on} className="font-medium"
                      aria-describedby={linked ? `quest-${qi}-recheck` : undefined} />
                    {linked && <p id={`quest-${qi}-recheck`} className="text-xs text-muted-foreground">{t("integrationReview.project.recheck")}</p>}
                    {!linked && (
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="text-muted-foreground">{t("integrationReview.quests.form")}</span>
                        {(["quete", "collectif", "lieu"] as const).map((f) => (
                          <button key={f} type="button" disabled={!c.on} onClick={() => setQuest(qi, { form: f })}
                            className={`rounded-full border px-2.5 py-1 ${form === f ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground"}`}>
                            {t(`integrationReview.form.${f}`)}
                          </button>
                        ))}
                      </div>
                    )}
                    {!linked && form === "quete" && (
                      <div className="space-y-1">
                        <label htmlFor={`quest-${qi}-objective`} className="text-xs font-medium">{t("integrationReview.quests.objective")}</label>
                        <Input id={`quest-${qi}-objective`} value={c.objective ?? ""} onChange={(e) => setQuest(qi, { objective: e.target.value })} disabled={!c.on}
                          placeholder={t("integrationReview.quests.objectivePlaceholder")} aria-invalid={noObjective} className={noObjective ? "border-destructive" : ""} />
                        {q.echeance && <p className="text-xs text-muted-foreground">{t("integrationReview.quests.deadline", { when: q.echeance })}</p>}
                        {!c.on && !q.objectif?.trim() && <p className="text-xs text-muted-foreground">{t("integrationReview.quests.needsObjective")}</p>}
                        {noObjective && <p className="text-xs text-destructive">{t("integrationReview.quests.needsObjective")}</p>}
                      </div>
                    )}
                    {!linked && form !== "quete" && <p className="text-xs text-muted-foreground">{t("integrationReview.quests.notQuest")}</p>}
                    {!linked && <Textarea id={`quest-${qi}-description`} value={c.description} onChange={(e) => setQuest(qi, { description: e.target.value })} disabled={!c.on} rows={3} placeholder={t("integrationReview.quests.noDescription")} />}
                    {found.length > 0 && (
                      <fieldset className="rounded-xl bg-muted/40 p-3 space-y-2" disabled={!c.on}>
                        <legend className="text-sm font-medium px-1">{t("integrationReview.project.title")}</legend>
                        {[...found.map((m) => ({ id: m.id, m })), { id: NEW_QUEST, m: null as ProjectMatch | null }].map(({ id, m }) => (
                          <label key={id} className="flex items-center gap-2 text-sm cursor-pointer min-h-[32px]">
                            <input type="radio" name={`project-${qi}`} className="accent-[hsl(var(--primary))]"
                              checked={(pd.kind === "create" ? NEW_QUEST : pd.match.id) === id} onChange={() => setProjectChoice((p) => ({ ...p, [qi]: id }))} />
                            <span className="flex-1">
                              {m
                                ? t(m.kind === "guild" ? "integrationReview.project.linkGuild" : "integrationReview.project.linkQuest", { name: m.name })
                                : t("integrationReview.project.createNew")}
                              {m?.status === "COMPLETED" && <span className="text-muted-foreground"> {t("integrationReview.project.done")}</span>}
                            </span>
                            {m && <Link className="text-xs text-primary underline" to={m.kind === "guild" ? `/guilds/${m.id}` : `/quests/${m.id}`} target="_blank">{t("integrationReview.project.open")}</Link>}
                          </label>
                        ))}
                        {linked && (
                          <p className="text-xs text-muted-foreground">
                            {pd.match.i_am_admin ? t("integrationReview.project.direct") : t("integrationReview.project.ask")}
                            {q.besoins.length > 0 && !needsOn && ` ${t("integrationReview.project.needsElsewhere")}`}
                          </p>
                        )}
                      </fieldset>
                    )}
                    {c.on && (
                      <EntityPicker kinds={["quest", "guild"]} excludeIds={found.map((m) => m.id)}
                        label={found.length ? t("integrationReview.pick.other") : t("integrationReview.pick.existsProject")}
                        onPick={(e) => {
                          setPickedProjects((p) => [...p, { idx: qi, kind: e.kind === "guild" ? "guild" : "quest", id: e.id, name: e.name, status: e.kind === "quest" ? e.detail : null, i_am_admin: e.i_am_admin }]);
                          setProjectChoice((p) => ({ ...p, [qi]: e.id }));
                        }} />
                    )}
                    {(q.nature !== "projet" || q.dimensions.length > 0 || (selection.themes && q.thematiques.length > 0)) && (
                      <div className="flex flex-wrap gap-1">
                        {q.nature !== "projet" && <Badge variant="secondary" className="text-[11px]">{t(`integrationReview.nature.${q.nature}`)}</Badge>}
                        {q.dimensions.map((d) => <Badge key={d} variant="secondary" className="text-[11px]">{t(`integrationReview.dimensions.${d}`)}</Badge>)}
                        {selection.themes && q.thematiques.map((s) => <Badge key={s} variant="outline" className="text-[11px]">{themeName(s)}</Badge>)}
                      </div>
                    )}
                    {q.vitrine && (
                      <div className="rounded-lg bg-primary/5 p-2.5">
                        <p className="text-xs font-medium text-primary flex items-center gap-1"><Sparkles className="h-3 w-3" />{t("integrationReview.showcase")}</p>
                        <p className="text-sm mt-0.5">{q.vitrine.raison}</p>
                        <SourceLine source={q.vitrine.source} />
                      </div>
                    )}
                    {q.image && !linked && (
                      <label className="flex items-center gap-3 text-sm cursor-pointer">
                        <Checkbox checked={!!c.image && !broken.has(q.image.url)} disabled={!c.on || broken.has(q.image.url)}
                          onCheckedChange={(v) => setQuest(qi, { image: v === true })} />
                        {!broken.has(q.image.url) && (
                          <ImagePreview url={q.image.url} onBroken={markBroken} className="h-14 w-24 shrink-0 rounded-md border border-border object-cover" />
                        )}
                        <span className="min-w-0">
                          {t("integrationReview.quests.image")}
                          {broken.has(q.image.url) && <span className="block text-xs text-destructive">{t("integrationReview.imageBroken")}</span>}
                          <SourceLine source={q.image.source} />
                        </span>
                      </label>
                    )}
                    <div className={`flex flex-wrap items-center gap-x-4 gap-y-1 ${linked || form !== "quete" ? "hidden" : ""}`}>
                      <span className="text-xs text-muted-foreground">{t(`integrationReview.questState.${q.statut}`)}</span>
                      <label className="flex items-center gap-2 text-xs cursor-pointer">
                        <Switch checked={c.visible} onCheckedChange={(v) => setQuest(qi, { visible: v })} disabled={!c.on} />
                        {c.visible ? t("integrationReview.quests.visible") : t("integrationReview.quests.hidden")}
                      </label>
                    </div>
                    <SourceLine source={q.source} />
                  </div>
                  <StateBadge state={linked ? "exist" : "new"} />
                </div>
                {q.besoins.length > 0 && (linked || form === "quete") && (
                  <ul className="ml-7 space-y-1.5">
                    {q.besoins.map((n, ni) => (
                      <li key={ni}>
                        <label className="flex items-start gap-3 rounded-lg border border-border/70 p-2.5 cursor-pointer">
                          <Checkbox checked={c.needs[ni] && needsOn} disabled={!needsOn} className="mt-0.5"
                            onCheckedChange={(v) => setQuest(qi, { needs: c.needs.map((x, i) => (i === ni ? v === true : x)) })} />
                          <span className="min-w-0 flex-1">
                            <span className="text-sm font-medium">{n.titre}</span>{" "}
                            <Badge variant="outline" className="text-[11px] ml-1">{t(`matchOpportunities.category.${n.categorie}`, n.categorie)}</Badge>
                            {n.description && <span className="block text-xs text-muted-foreground mt-0.5">{n.description}</span>}
                            <SourceLine source={n.source} />
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            );
          })}
        </section>

        {dossier.acteurs.length > 0 && (
          <section className="space-y-3">
            <div>
              <h2 className="font-display text-xl font-semibold">{t("integrationReview.actors.title", { count: dossier.acteurs.length })}</h2>
              <p className="text-sm text-muted-foreground">{t("integrationReview.actors.hint")}</p>
            </div>
            {dossier.acteurs.map((a, ai) => {
              const c = (selection.actors ?? [])[ai];
              if (!c) return null;
              const found = actorMatches(allActorFound, ai);
              const d = decideActor(allActorFound, ai, actorChoice[ai]);
              const titles = c.projects.map((qi) => (applied ?? selection).quests[qi]?.title).filter(Boolean);
              const linkedQuests = applied ? actorTargets(applied, { ...c, link: d.kind === "link" ? { entity_type: d.match.entity_type, id: d.match.id } : null }) : [];
              // Sans fiche : elle sera créée à cet id, sans gestionnaire ; l'invitation y mène pour que la structure la revendique.
              const ficheUrl = `${window.location.origin}/companies/${c.newId ?? actorCompanyId(draftId, ai)}`;
              const invite = t("integrationReview.actors.claimInvitation", { name: a.nom, project: titles[0] ?? org.nom, url: ficheUrl });
              return (
                <article key={ai} className={`rounded-2xl border bg-card p-4 space-y-2 ${c.on ? "border-border" : "border-dashed border-border opacity-60"}`}>
                  <div className="flex items-start gap-3">
                    <Checkbox checked={c.on} onCheckedChange={(v) => setActor(ai, { on: v === true })} className="mt-1" aria-label={t("integrationReview.actors.include")} />
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{a.nom}</span>
                        <Badge variant="outline" className="text-[11px]">{t(`integrationReview.role.${a.role}`)}</Badge>
                      </p>
                      {a.site && <p className="text-xs text-muted-foreground break-all">{a.site}</p>}
                      {titles.length > 0
                        ? <p className="text-xs text-muted-foreground">{t("integrationReview.actors.projects", { titles: titles.join(", ") })}</p>
                        : <p className="text-xs text-muted-foreground">{t("integrationReview.actors.noProject")}</p>}
                      <SourceLine source={a.source} />
                    </div>
                    <StateBadge state={d.kind === "link" ? "exist" : c.on ? "new" : "gap"} />
                  </div>
                  {found.length > 0 && (
                    <fieldset className="ml-7 rounded-xl bg-muted/40 p-3 space-y-1" disabled={!c.on}>
                      {[...found.map((m) => ({ id: m.id, label: t("integrationReview.actors.link", { name: m.name }) })), { id: INVITE_ACTOR, label: t("integrationReview.actors.notSame") }].map((o) => (
                        <label key={o.id} className="flex items-center gap-2 text-sm cursor-pointer min-h-[32px]">
                          <input type="radio" name={`actor-${ai}`} className="accent-[hsl(var(--primary))]"
                            checked={(d.kind === "link" ? d.match.id : INVITE_ACTOR) === o.id} onChange={() => setActorChoice((p) => ({ ...p, [ai]: o.id }))} />
                          {o.label}
                        </label>
                      ))}
                      {d.kind === "link" && linkedQuests.length > 0 && <p className="text-xs text-muted-foreground">{t("integrationReview.actors.pending")}</p>}
                    </fieldset>
                  )}
                  {c.on && (
                    <div className="ml-7">
                      <EntityPicker kinds={["company", "guild"]} excludeIds={found.map((m) => m.id)}
                        label={found.length ? t("integrationReview.pick.other") : t("integrationReview.pick.existsActor")}
                        onPick={(e) => {
                          setPickedActors((p) => [...p, { idx: ai, entity_type: e.kind === "guild" ? "GUILD" : "COMPANY", id: e.id, name: e.name, i_am_admin: e.i_am_admin }]);
                          setActorChoice((p) => ({ ...p, [ai]: e.id }));
                        }} />
                    </div>
                  )}
                  {c.on && d.kind === "invite" && (
                    <div className="ml-7 rounded-xl border border-dashed border-border p-3 space-y-2">
                      <p className="text-xs text-muted-foreground">{t("integrationReview.actors.willCreate")}</p>
                      <p className="text-xs font-medium">{t("integrationReview.actors.inviteText")}</p>
                      <pre className="whitespace-pre-wrap break-words font-sans text-xs text-muted-foreground">{invite}</pre>
                      <Button size="sm" variant="outline" type="button"
                        onClick={() => navigator.clipboard.writeText(invite).then(() => toast.success(t("integrationReview.actors.copied")))}>
                        <Copy className="mr-1.5 h-3.5 w-3.5" />{t("integrationReview.actors.copy")}
                      </Button>
                    </div>
                  )}
                </article>
              );
            })}
          </section>
        )}

        <section className="rounded-2xl border border-border p-4 flex items-start gap-3">
          <Radar className="h-5 w-5 text-primary shrink-0 mt-0.5" />
          <div className="flex-1 space-y-1">
            <label htmlFor="prepare-watch" className="text-sm font-medium">{t("integrationReview.watch.title")}</label>
            <p className="text-xs text-muted-foreground">{t("integrationReview.watch.text")}</p>
          </div>
          <Switch id="prepare-watch" checked={prepareWatch} onCheckedChange={setPrepareWatch} />
        </section>

        <HoldForPiSwitch id="integration-hold-for-pi" checked={holdForPi} onCheckedChange={setHoldChoice} />

        {(dossier.manquant.length > 0 || later.length > 0) && (
          <section className="rounded-2xl border border-dashed border-border p-4 space-y-2 text-sm">
            {dossier.manquant.length > 0 && (
              <p><span className="font-medium">{t("integrationReview.missing")}</span> <span className="text-muted-foreground">{dossier.manquant.join(", ")}</span></p>
            )}
            {later.length > 0 && (
              <p className="text-muted-foreground">{t("integrationReview.later", { items: later.map((k) => t(`integrationReview.laterKeys.${k}`)).join(", ") })}</p>
            )}
          </section>
        )}
      </div>

      {/* Sur mobile, la barre d'onglets du bas (AppNav, h-14) couvrait ces boutons : on se pose au-dessus. */}
      <div
        className="fixed inset-x-0 z-40 border-t border-border bg-background/95 backdrop-blur"
        style={{ bottom: isMobile ? "calc(3.5rem + env(safe-area-inset-bottom, 0px))" : 0 }}
      >
        <div className="max-w-3xl mx-auto px-4 py-3 flex flex-wrap items-center gap-x-3 gap-y-2">
          {running ? (
            <div className="flex-1 min-w-[200px] space-y-1">
              <Progress value={(running.done / Math.max(1, running.total)) * 100} />
              <p className="text-xs text-muted-foreground">{t("integrationReview.creating", { done: running.done, total: running.total })}</p>
            </div>
          ) : (
            <p className="flex-1 min-w-[200px] text-sm text-muted-foreground">
              {missingObjective
                ? t("integrationReview.cannotValidateObjective")
                : canValidateHolder(holder, decision, companyDecision)
                  ? [summary,
                    updatedFields ? t("integrationReview.update.summary", { count: updatedFields }) : ""].filter(Boolean).join(" ")
                  : t("integrationReview.cannotValidate")}
            </p>
          )}
          <div className="flex w-full sm:w-auto items-center justify-end gap-2">
          <Button variant="ghost" onClick={toggleHold} disabled={!!running}>
            {isHeld ? <PlayCircle className="h-4 w-4 mr-1.5" /> : <PauseCircle className="h-4 w-4 mr-1.5" />}
            {isHeld ? t("integrationReview.resume") : t("integrationReview.hold")}
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild><Button variant="ghost" disabled={!!running}>{t("integrationReview.delete")}</Button></AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t("integrationReview.deleteTitle")}</AlertDialogTitle>
                <AlertDialogDescription>{t("integrationReview.deleteText")}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t("integrationReview.cancel")}</AlertDialogCancel>
                <AlertDialogAction onClick={remove}>{t("integrationReview.delete")}</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          {!lookupsReady && <span className="text-xs text-muted-foreground">{t("integrationReview.lookingUp")}</span>}
          <Button onClick={validate} disabled={!!running || !validable}>
            {running && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
            {withGuild && decision.kind === "link" ? t("integrationReview.validateLink") : t("integrationReview.validate")}
          </Button>
          </div>
        </div>
      </div>
    </PageShell>
  );
}
