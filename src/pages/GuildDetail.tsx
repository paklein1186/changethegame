import { EntityCompletionPanel } from "@/components/completion/EntityCompletionPanel";
import { EntityMoreActions } from "@/components/common/EntityMoreActions";
import { showsInternalEconomy } from "@/lib/publicEconomy";
import { notifText } from "@/lib/notificationText";
import { GuildMemberSectors } from "@/components/guild/GuildMemberSectors";
import { NewsSection } from "@/components/feed/NewsSection";
import { NewsFeed } from "@/components/feed/NewsFeed";
import { useParams, Link, useNavigate, useSearchParams } from "react-router-dom";
import { useGuildMemberCounts } from "@/hooks/useGuildMemberCounts";
import { DeletedEntityBanner } from "@/components/entity/DeletedEntityBanner";
import { notifyEntityFollowersAndMembers } from "@/lib/notifyEntityActivity";
import { lazy, Suspense, useState, useMemo } from "react";
import { guildFollowState } from "@/lib/guildFollowState";
import { useContentTranslations } from "@/hooks/useContentTranslation";
import { useAutoTranslateEntity } from "@/hooks/useAutoTranslateEntity";
import { useTranslation } from "react-i18next";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { Switch } from "@/components/ui/switch";
import { motion } from "framer-motion";
import {
  Shield, Users, Compass, ArrowLeft, Heart, Briefcase, Star,
  CircleDot, MapPin, Hash, CheckCircle, AlertCircle, Plus, Clock, Euro, Video,
  UserMinus, Settings, LayoutGrid, FileText, CalendarDays, Bot, Sparkles, Brain,
  MoreHorizontal, Pencil, Trash2, Vote, MessageCircle, ListChecks, Wallet, Calendar, CreditCard, Building2,
} from "lucide-react";
import { CurrencyIcon } from "@/components/CurrencyIcon";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { PageShell } from "@/components/PageShell";
import { EntityQuestsFilters } from "@/components/EntityQuestsFilters";
import { QuestStarButton } from "@/components/QuestStarButton";
import { ImageUpload } from "@/components/ImageUpload";
import { CommentThread } from "@/components/CommentThread";
import { PlanLimitBadge } from "@/components/PlanLimitBadge";
import { usePlanLimits } from "@/hooks/usePlanLimits";
import { CommentTargetType, FollowTargetType, GuildJoinPolicy, OnlineLocationType, ReportTargetType } from "@/types/enums";
import { AutoGuildBanner } from "@/components/guild/AutoGuildBanner";
import { DraftBanner } from "@/components/DraftBanner";
import { PiContextSetter } from "@/components/assistant/PiContextSetter";
import { useFollow } from "@/hooks/useFollow";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient, useQuery } from "@tanstack/react-query";
import { callFunction } from "@/lib/callFunction";
import { supabase } from "@/integrations/supabase/client";
import { useGuildById, useGuildMembersWithProfiles, useServicesForGuild, useQuestsForGuild, useAchievementsForQuests, usePublicProfile } from "@/hooks/useEntityQueries";
import { formatDistanceToNow } from "date-fns";
import { SocialLinksDisplay } from "@/components/SocialLinks";
import { isAdmin as checkIsGlobalAdmin, useUserRoles } from "@/lib/admin";
import { EntityJoinButton } from "@/components/EntityJoinButton";
import { EntityFollowersCount } from "@/components/FollowersDialog";
import { GuildKanbanBoard } from "@/components/guild/GuildKanbanBoard";
import { GuildDocsSpace } from "@/components/guild/GuildDocsSpace";
import { GuildEvents } from "@/components/guild/GuildEvents";
import { UnitChat } from "@/components/UnitChat";
import { FacilitatorPanel } from "@/components/FacilitatorPanel";
import { MemoryEnginePanel } from "@/components/MemoryEnginePanel";
// FeedSection removed — Agora content merged into Discussions #General room
import { GuildDiscussionTab } from "@/components/guild/GuildDiscussionTab";
import { ServicesList } from "@/components/ServicesList";
import { GuildDecisions } from "@/components/guild/GuildDecisions";
import { XpLevelBadge } from "@/components/XpLevelBadge";
import { computeLevelFromXp } from "@/lib/xpCreditsConfig";
import { GuildNetworkStructures, GuildQuestPeople } from "@/components/guild/GuildNetworkSections";
import { useGuildNetwork } from "@/hooks/useGuildNetwork";
import { groupGuildNetwork } from "@/lib/guildNetwork";
import { PublicExploreCTA } from "@/components/PublicExploreCTA";
import { GuestOnboardingAssistant } from "@/components/GuestOnboardingAssistant";
import { GuestContentGate, useIsGuest } from "@/components/GuestContentGate";
import { guildDescriptionIsPublic } from "@/lib/guildCard";
import { IntegrationOrigin } from "@/components/entity/IntegrationOrigin";
import { EntityEditSuggestions } from "@/components/entity/EntityEditSuggestions";
import { guildDuesMode, hidesInternalEconomy } from "@/lib/guildSettingsSections";
import { InviteLinkButton } from "@/components/InviteLinkButton";
import { useRememberInviteRef } from "@/hooks/useInviteRef";
import { GuildFirstSteps } from "@/components/guild/GuildFirstSteps";
import { TrustNodeType } from "@/types/enums";
import { TopTrustedMembers } from "@/components/trust/TopTrustedMembers";
import { EntityApplicationsTab } from "@/components/EntityApplicationsTab";
import { useEntityRoles } from "@/hooks/useEntityRoles";
import { SortableTabsList, type TabDefinition } from "@/components/SortableTabsList";
import { HighlightedPostsTiles } from "@/components/guild/HighlightedPostsTiles";
import { UnitAgentsTab } from "@/components/UnitAgentsTab";
import { SendOfficialMessageDialog } from "@/components/SendOfficialMessageDialog";
import { BroadcastMessageDialog } from "@/components/BroadcastMessageDialog";
import { GuildRitualsTab } from "@/components/guild/GuildRitualsTab";
import { TrustTab } from "@/components/trust/TrustTab";
import { GraphView } from "@/components/graph/GraphView";
import { LivingTab } from "@/components/living/LivingTab";
import { PendingAffiliationRequests } from "@/components/entity/PendingAffiliationRequests";
import { PendingSiteQuests } from "@/components/guild/PendingSiteQuests";
import { GuildQuestNeeds } from "@/components/guild/GuildQuestNeeds";
import { GuildQuestResources } from "@/components/guild/GuildQuestResources";
import { BookOpen, Leaf, Loader2, Megaphone, MessagesSquare, Network } from "lucide-react";
import { SectionBanner, HintTooltip, EmptyHint, HINTS } from "@/components/onboarding/ContextualHint";
import { usePersona } from "@/hooks/usePersona";
import { GuildMembershipCard } from "@/components/guild/GuildMembershipCard";
import { availableTab, resolveTab } from "@/lib/tabAliases";
import { GuildEuroMembershipCard } from "@/components/guild/GuildEuroMembershipCard";
import { GuildAdherentBadge } from "@/components/guild/GuildAdherentBadge";
import { GuildOVNTab } from "@/components/guild/GuildOVNTab";
import { GuildContributionMap } from "@/components/ocu/GuildContributionMap";
import { GuildMonetizationTab } from "@/components/guild/GuildMonetizationTab";
import { useQuestHostsBatch } from "@/hooks/useQuestHosts";
import { QuestThumbnail } from "@/components/quest/QuestHostChips";
import { useGuildMembership, guildDuesGate, guildHasDuesRules, useGuildDuesInOrder } from "@/hooks/useGuildMembership";
import { GuildCTGStat } from "@/components/ctg/CTGIntegrationWidgets";
import { translateTopicName, translateEntityType } from "@/lib/entityLabels";
import { OpportunitiesPanel } from "@/components/opportunities/OpportunitiesPanel";
import { GUILD_CAPABILITIES_ANCHOR, HiddenOpportunitiesHint, useGuildCapabilitiesToConfirm } from "@/components/opportunities/GuildCapabilitiesToConfirm";
import { CapabilitiesPanel } from "@/components/opportunities/CapabilitiesPanel";
import { EntityMethodologies } from "@/components/methodology/EntityMethodologies";
import { useEntityMethodologies } from "@/hooks/useMethodologies";
import { GUILD_METHODOLOGIES_OVERVIEW, entityMethodologyIds } from "@/lib/entityMethodologies";
import { ViewAsBar } from "@/components/viewAs/ViewAsBar";
import { PreviewGuard } from "@/components/viewAs/PreviewGuard";
import { PreviewOmitted } from "@/components/viewAs/PreviewOmitted";
import { ViewAsProvider, useDataClient, useViewAs } from "@/components/viewAs/ViewAsContext";
import { GUILD_GUEST_TABS, VIEW_AS_PARAM, guildMainTabs, guildMoreItems, guildViewer, previewModeFor } from "@/lib/viewAs";
const MethodologiesExplore = lazy(() => import("@/pages/MethodologiesExplore"));
/** Extracted tabs bar with admin-reorderable tabs — order stored in guild features_config */
function GuildTabsBar({ allTabs, defaultOrder, isAdmin, guildId, featuresConfig }: {
  allTabs: TabDefinition[]; defaultOrder: string[];
  isAdmin: boolean; guildId: string; featuresConfig: any;
}) {
  const qc = useQueryClient();
  const savedOrder: string[] = featuresConfig?.tabOrder || [];

  // Merge saved order with defaults
  const orderedTabs = useMemo(() => {
    if (!savedOrder.length) return defaultOrder;
    const valid = savedOrder.filter((t: string) => defaultOrder.includes(t));
    const remaining = defaultOrder.filter((t) => !valid.includes(t));
    return [...valid, ...remaining];
  }, [savedOrder, defaultOrder]);

  const saveOrder = async (newOrder: string[]) => {
    const updated = { ...featuresConfig, tabOrder: newOrder };
    await supabase.from("guilds").update({ features_config: updated }).eq("id", guildId);
    qc.invalidateQueries({ queryKey: ["guild", guildId] });
  };

  const resetOrder = async () => {
    const { tabOrder, ...rest } = featuresConfig || {};
    await supabase.from("guilds").update({ features_config: rest }).eq("id", guildId);
    qc.invalidateQueries({ queryKey: ["guild", guildId] });
  };

  if (isAdmin) {
    return (
      <div className="group/tabs flex items-center gap-1">
        <SortableTabsList
          tabs={allTabs}
          orderedKeys={orderedTabs}
          onReorder={saveOrder}
          onReset={resetOrder}
          isCustomized={savedOrder.length > 0}
        />
      </div>
    );
  }

  const sorted = allTabs
    .filter((t) => t.visible !== false)
    .sort((a, b) => {
      const ai = orderedTabs.indexOf(a.value);
      const bi = orderedTabs.indexOf(b.value);
      return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
    });

  return (
    <TabsList>
      {sorted.map((t) => (
        <TabsTrigger key={t.value} value={t.value}>{t.label}</TabsTrigger>
      ))}
    </TabsList>
  );
}

/** Clustered subtabs: News (guild and its quests), Discussions, Docs, Decisions, Rituals */
const ACTIVITY_SUBS = ["news", "discussions", "docs", "decisions", "rituals"];
/** Réglages d'outils de la guilde, avec les valeurs par défaut de la page. */
const DEFAULT_GUILD_FEATURES = { docsSpace: true, events: true, discussionTab: true, discussionAccess: "members", discussionPostPermission: "MEMBER", rituals: true };
const fc0 = (guild: any) => (typeof guild?.features_config === "object" && guild?.features_config ? { ...DEFAULT_GUILD_FEATURES, ...guild.features_config } : DEFAULT_GUILD_FEATURES);
/** Ancre de la carte de cotisation, où mène « Adhérer ». */
const DUES_ANCHOR = "guild-dues";

function HumanInteractionsCluster({ guild, fc, isAdmin, isMember, currentUser, currentMembership, members, territories, topics, guildMembership, duesInOrder, initialSub }: {
  guild: any; fc: any; isAdmin: boolean; isMember: boolean; currentUser: any; currentMembership: any; members: any[]; territories: any[]; topics: any[];
  guildMembership?: any; duesInOrder?: boolean; initialSub?: string;
}) {
  const { t } = useTranslation();
  const [sub, setSub] = useState(initialSub && ACTIVITY_SUBS.includes(initialSub) ? initialSub : "news");
  return (
    <Tabs value={sub} onValueChange={setSub}>
      <TabsList>
        <TabsTrigger value="news"><Megaphone className="h-3.5 w-3.5 mr-1" />{t("guildActivity.tabs.news")}</TabsTrigger>
        <TabsTrigger value="discussions"><MessageCircle className="h-3.5 w-3.5 mr-1" />{t("guildActivity.tabs.discussions")}</TabsTrigger>
        <TabsTrigger value="docs"><FileText className="h-3.5 w-3.5 mr-1" />{t("guildActivity.tabs.docs")}</TabsTrigger>
        <TabsTrigger value="decisions"><Vote className="h-3.5 w-3.5 mr-1" />{t("guildActivity.tabs.decisions")}</TabsTrigger>
        <TabsTrigger value="rituals"><Calendar className="h-3.5 w-3.5 mr-1" />{t("guildActivity.tabs.rituals")}</TabsTrigger>
      </TabsList>
      <TabsContent value="news" className="mt-4">
        <p className="mb-3 text-xs text-muted-foreground">{t("guildActivity.newsHint")}</p>
        <NewsFeed scope="guild" id={guild.id} />
      </TabsContent>
      <TabsContent value="discussions" className="mt-4">
        {(fc as any).discussionTab ? (
          <GuildDiscussionTab
            guildId={guild.id}
            guildName={guild.name}
            isAdmin={isAdmin}
            isMember={isMember}
            canPost={isAdmin || (isMember && (fc as any).discussionPostPermission !== "ADMIN")}
            initialTerritoryIds={territories.map((t: any) => t.id)}
            initialTopicIds={topics.map((t: any) => t.id)}
          />
        ) : (
          <p className="text-muted-foreground">{t("guildActivity.disabled.discussions")}</p>
        )}
      </TabsContent>
      <TabsContent value="docs" className="mt-4">
        {(fc as any).docsSpace ? (
          <GuildDocsSpace guildId={guild.id} isMember={isMember} isAdmin={isAdmin} />
        ) : (
          <p className="text-muted-foreground">{t("guildActivity.disabled.docs")}</p>
        )}
      </TabsContent>
      <TabsContent value="decisions" className="mt-4">
        {(() => {
          if (guildDuesGate(guild, "voting", { isAdmin, duesInOrder }) === "dues_required") {
            return <p className="text-muted-foreground">{t("guildActivity.disabled.membersOnlyGovernance")}</p>;
          }
          if (!isMember) {
            return <p className="text-muted-foreground">{t("guildActivity.disabled.joinToParticipate")}</p>;
          }
          return (
            <GuildDecisions
              guildId={guild.id}
              isAdmin={isAdmin}
              isMember={isMember}
              currentUserId={currentUser.id}
              memberCount={members.length}
              currentUserRole={currentMembership?.role}
              featuresConfig={fc}
            />
          );
        })()}
      </TabsContent>
      <TabsContent value="rituals" className="mt-4">
        {(fc as any).rituals ? (
          <GuildRitualsTab guildId={guild.id} isAdmin={isAdmin} isMember={isMember} />
        ) : (
          <p className="text-muted-foreground">{t("guildActivity.disabled.rituals")}</p>
        )}
      </TabsContent>
    </Tabs>
  );
}

/** AI Studio — single panel with internal mode toggle: Chat · Tools · Memory · Agents · Settings */
type AIMode = "chat" | "tools" | "memory" | "agents" | "settings";

function AIStudioPanel({ guild, isAdmin, isMember }: {
  guild: any; isAdmin: boolean; isMember: boolean;
}) {
  const { t } = useTranslation();
  // Le mode a son adresse (?tab=ai&mode=agents, audit UX du 28/12) : on peut l'envoyer ou y revenir.
  const [aiParams, setAiParams] = useSearchParams();
  const urlMode = aiParams.get("mode") as AIMode | null;
  const mode: AIMode = urlMode && ["chat", "tools", "memory", "agents", "settings"].includes(urlMode) ? urlMode : "chat";
  const setMode = (m: AIMode) => setAiParams((prev) => {
    const next = new URLSearchParams(prev);
    if (m === "chat") next.delete("mode"); else next.set("mode", m);
    return next;
  }, { replace: true });

  const modes: { key: AIMode; label: string; icon: React.ReactNode; adminOnly?: boolean }[] = [
    { key: "chat", label: t("guildActivity.aiModes.chat"), icon: <MessagesSquare className="h-3.5 w-3.5" /> },
    { key: "tools", label: t("guildActivity.aiModes.tools"), icon: <Sparkles className="h-3.5 w-3.5" /> },
    { key: "memory", label: t("guildActivity.aiModes.memory"), icon: <Brain className="h-3.5 w-3.5" /> },
    // Les membres voient et utilisent les agents de leur guilde, chacun selon son réglage (gratuit pour les membres,
    // payant…) ; les admins gardent la main sur le choix et les réglages (décision de PA, audit UX du 28/12).
    { key: "agents", label: t("guildActivity.aiModes.agents"), icon: <Bot className="h-3.5 w-3.5" /> },
    { key: "settings", label: t("guildActivity.aiModes.settings"), icon: <Settings className="h-3.5 w-3.5" />, adminOnly: true },
  ];

  const visibleModes = modes.filter((m) => !m.adminOnly || isAdmin);
  // En aperçu (« Voir en tant que »), l'atelier n'est pas ouvert : il converse et écrit au nom de la personne.
  const { readOnly } = useViewAs();
  if (readOnly) return <PreviewOmitted />;

  return (
    <div className="space-y-4">
      {/* Mode toggle bar */}
      <div role="group" aria-label={t("guildActivity.aiModes.label")} className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-muted p-1">
        {visibleModes.map((m) => (
          <button
            key={m.key}
            type="button"
            aria-pressed={mode === m.key}
            onClick={() => setMode(m.key)}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 min-h-10 sm:min-h-8 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              mode === m.key
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {m.icon}
            {m.label}
          </button>
        ))}
      </div>

      {/* Active mode content */}
      {mode === "chat" && (
        <UnitChat entityType="GUILD" entityId={guild.id} entityName={guild.name} />
      )}
      {mode === "tools" && (
        <FacilitatorPanel entityType="GUILD" entityId={guild.id} entityName={guild.name} isAdmin={isAdmin} />
      )}
      {mode === "memory" && (
        <MemoryEnginePanel entityType="GUILD" entityId={guild.id} entityName={guild.name} />
      )}
      {mode === "agents" && (isMember || isAdmin) && (
        <UnitAgentsTab unitType="guild" unitId={guild.id} unitName={guild.name} isAdmin={isAdmin} />
      )}
      {mode === "settings" && isAdmin && (
        <GuildMonetizationTab guildId={guild.id} guildName={guild.name} isAdmin={isAdmin} />
      )}
    </div>
  );
}

/**
 * Page de guilde. Ses admins peuvent la regarder comme un membre ordinaire ou comme un visiteur sans compte
 * (?vue=membre|public, src/lib/viewAs.ts) : Public lit sans session, Membre simule les règles de la page, et
 * l'aperçu n'écrit rien. Pour toute autre personne, ?vue= n'a aucun effet.
 */
export default function GuildDetail() {
  const { id } = useParams<{ id: string }>();
  const { data: guild } = useGuildById(id);
  const currentUser = useCurrentUser();
  const [params] = useSearchParams();
  // Admin de la guilde (guild_members.role = ADMIN), ou admin de la plateforme comme pour les quêtes (PA, 2026-12-15).
  const { isAdmin: isPlatformAdmin } = useUserRoles(currentUser.id || undefined);
  const canAdminister = !!currentUser.id && (isPlatformAdmin
    || (guild?.guild_members || []).some((gm: any) => gm.user_id === currentUser.id && gm.role === "ADMIN"));
  const mode = previewModeFor(params.get(VIEW_AS_PARAM), canAdminister);
  return (
    <PageShell>
      <ViewAsBar canAdminister={canAdminister} mode={mode} entity="guild" />
      <ViewAsProvider key={mode ?? "self"} mode={mode}>
        <PreviewGuard active={mode !== null}>
          <GuildDetailView />
        </PreviewGuard>
      </ViewAsProvider>
    </PageShell>
  );
}

function GuildDetailView() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  // Aperçu en cours (null hors aperçu) : Public lit sans session, Membre simule, rien ne s'écrit.
  const { mode, readOnly } = useViewAs();
  const publicPreview = mode === "public";
  const { client: dataClient, key: dataKey } = useDataClient();
  const { data: guild, isLoading } = useGuildById(id);
  const { data: membersData } = useGuildMembersWithProfiles(id);
  const { data: guildMethodologies } = useEntityMethodologies("GUILD", id);
  const memberUserIds = useMemo(() => (membersData || []).map((m: any) => m.user_id), [membersData]);
  const { data: membersCTGSum = 0 } = useQuery({
    queryKey: dataKey(["guild-members-ctg", id, memberUserIds]),
    enabled: memberUserIds.length > 0,
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data } = await (dataClient.rpc as any)("guild_members_ctg_total", { p_guild_id: id });
      return Number(data ?? 0);
    },
  });
  const _fc = typeof guild?.features_config === "object" && guild?.features_config ? guild.features_config : {};
  const showMemberServices = (_fc as any).showMemberServices !== false;
  const { data: guildServices } = useServicesForGuild(id, showMemberServices);
  const { data: guildQuests } = useQuestsForGuild(id);
  const currentUser = useCurrentUser();
  // Un visiteur ne lit pas la liste des membres, seulement leur nombre (guild_member_counts, décision de PA du 11/12).
  const { data: publicCounts } = useGuildMemberCounts(id ? [id] : [], !currentUser.id);
  const { persona } = usePersona();
  const { toast } = useToast();
  const qc = useQueryClient();
  const { isFollowing, toggle: toggleFollow } = useFollow(FollowTargetType.GUILD, id!);
  const { data: creator } = usePublicProfile(guild?.created_by_user_id);
  const { getRolesForUser, roles: entityRoles } = useEntityRoles("guild", id);

  const limits = usePlanLimits();
  const { membership: guildMembership } = useGuildMembership(id);
  const realDuesInOrder = useGuildDuesInOrder(id, guildHasDuesRules(guild as any));
  
  const [guildSp, setGuildSp] = useSearchParams();
  // Anciens noms d'onglets (notifications, Pi, liens) : voir src/lib/tabAliases.ts.
  const requestedTab = resolveTab("guild", guildSp.get("tab"), guildSp.get("section"));
  const setActiveTab = (v: string) => setGuildSp(prev => {
    const next = new URLSearchParams(prev);
    if (v === "overview") next.delete("tab"); else next.set("tab", v);
    return next;
  }, { replace: true });
  const [editSvcId, setEditSvcId] = useState<string | null>(null);
  const [authPromptOpen, setAuthPromptOpen] = useState(false);
  const [authPromptAction, setAuthPromptAction] = useState("");

  // Service creation
  const [createSvcOpen, setCreateSvcOpen] = useState(false);
  const [svcTitle, setSvcTitle] = useState("");
  const [svcDesc, setSvcDesc] = useState("");
  const [svcDuration, setSvcDuration] = useState("60");
  const [svcPrice, setSvcPrice] = useState("0");
  const [svcLocationType, setSvcLocationType] = useState<OnlineLocationType>(OnlineLocationType.JITSI);
  const [svcImageUrl, setSvcImageUrl] = useState<string | undefined>();
  const [svcDraft, setSvcDraft] = useState(false);

  // Achievement query based on quest IDs
  const questIds = (guildQuests || []).map((q: any) => q.id);
  const { data: guildAchievements } = useAchievementsForQuests(questIds);

  // ─── Auto-translation ───
  const { t, i18n } = useTranslation();
  const guildTrFields = useMemo(() => [
    { fieldName: "name", originalText: guild?.name ?? null },
    { fieldName: "description", originalText: guild?.description ?? null },
  ], [guild?.name, guild?.description]);
  const { translations: guildTr } = useContentTranslations("GUILD", id, guildTrFields);
  useAutoTranslateEntity("GUILD", id, guildTrFields, guildTr);
  const trName = (guildTr.name?.isTranslated ? guildTr.name.text : null) ?? guild?.name;
  const trDesc = (guildTr.description?.isTranslated ? guildTr.description.text : null) ?? guild?.description;

  // The three most recent quests (own, hosted or co-hosted), shown as thumbnails with their hosts.
  const recentQuests = useMemo(
    () => [...(guildQuests || [])]
      .filter((q: any) => !q.is_draft && !q.is_deleted)
      .sort((a: any, b: any) => String(b.created_at).localeCompare(String(a.created_at)))
      .slice(0, 3),
    [guildQuests],
  );
  const { data: recentHosts } = useQuestHostsBatch(recentQuests.map((q: any) => q.id));

  // Capacités de la guilde à confirmer (admins) : avant les retours anticipés, règle des hooks.
  const adminOfGuild = !readOnly && !!currentUser.id && (guild?.guild_members || []).some((gm: any) => gm.user_id === currentUser.id && gm.role === "ADMIN");
  const { data: capabilitiesToConfirm } = useGuildCapabilitiesToConfirm(guild?.id ?? "", adminOfGuild && !!guild?.id);
  // Le réseau (structures reliées, personnes des quêtes) : une seule requête, guild_network.
  const { data: networkRows } = useGuildNetwork(id);
  useDocumentTitle(guild?.name);
  // Lien d'invitation (?ref=invite.<jeton>) : gardé le temps de se connecter, consommé par join_entity.
  useRememberInviteRef("guild", readOnly ? undefined : id);
  const network = useMemo(() => groupGuildNetwork(networkRows ?? [], memberUserIds), [networkRows, memberUserIds]);

  // En aperçu, ni le statut d'admin de la plateforme ni celui de créateur ne s'appliquent : on regarde comme un autre.
  const isGlobalAdminView = !mode && checkIsGlobalAdmin(currentUser.email);
  if (isLoading) return <p>{t("guildHeader.loading")}</p>;
  if (!guild) return <p>{t("guildHeader.notFound")}</p>;
  if (guild.is_deleted && !isGlobalAdminView) return <p>{t("guildHeader.removed")}</p>;
  if (guild.is_draft && (mode || guild.created_by_user_id !== currentUser.id) && !isGlobalAdminView) return <p>{t("guildHeader.notFound")}</p>;

  const topics = (guild.guild_topics || []).map((gt: any) => gt.topics).filter(Boolean);
  const territories = (guild.guild_territories || []).map((gt: any) => gt.territories).filter(Boolean);
  const members = membersData || [];
  const publicMemberCount = currentUser.id ? undefined : publicCounts?.get(guild.id);
  const quests = guildQuests || [];
  const services = guildServices || [];
  const achievements = guildAchievements || [];

  const realMembership = currentUser.id ? (guild.guild_members || []).find((gm: any) => gm.user_id === currentUser.id) : undefined;
  // Les droits que la page applique : ceux de la personne, ou ceux d'un membre ordinaire / d'un visiteur en aperçu.
  const viewer = guildViewer(mode, {
    isLoggedIn: !!currentUser.id, isMember: !!realMembership, isAdmin: realMembership?.role === "ADMIN",
    role: realMembership?.role ?? null, duesInOrder: realDuesInOrder,
  }, { hasDuesRules: guildHasDuesRules(guild as any) });
  const { isLoggedIn, isMember, isAdmin, duesInOrder } = viewer;
  const currentMembership = viewer.role ? { ...(realMembership ?? {}), role: viewer.role } : undefined;
  // Onglet Méthodologies (PA, 2026-12-15) : dès que la guilde en édite, en emploie ou que ses membres en pratiquent ;
  // ses admins le voient aussi vide, pour y créer la première.
  const hasMethodologies = entityMethodologyIds(guildMethodologies).size > 0;
  // En aperçu public, les méthodologies ne passent pas par le client sans session : l'onglet n'y est pas montré.
  const mainTabs = guildMainTabs(viewer, {
    hasMethodologies: hasMethodologies && !publicPreview,
    publicDiscussions: !!((fc0(guild) as any).discussionTab && (fc0(guild) as any).discussionAccess === "public"),
  });
  const moreItems = guildMoreItems(viewer);
  const activeTab = availableTab("guild", requestedTab.tab, (tab) => (tab === "ai" ? isMember : tab === "methodologies" ? mainTabs.includes("methodologies") : true));
  const followState = guildFollowState(isFollowing, isMember, isAdmin);
  const descriptionPublic = guildDescriptionIsPublic(guild.join_policy);
  const duesMode = guildDuesMode(guild);
  // Guilde en euros : cachée à tous ; visiteur : XP, $CTG et Coins cachés partout (décision de PA du 26/12).
  const hideEconomy = !showsInternalEconomy({ signedIn: !!currentUser.id, euroGuild: hidesInternalEconomy(guild) });
  const openDues = () => {
    setActiveTab("overview");
    window.setTimeout(() => document.getElementById(DUES_ANCHOR)?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };

  const requireAuth = (action: string, callback?: () => void) => {
    if (!isLoggedIn) {
      setAuthPromptAction(action);
      setAuthPromptOpen(true);
      return;
    }
    callback?.();
  };

  // Feature flags
  const fc = fc0(guild);

  // Quitter fait tout perdre, formule en cours comprise (décision de PA, 2026-12-15) : la base retire tout
  // (leave_guild) ; une cotisation en euros qui prélève encore est d'abord arrêtée chez Stripe (guild-leave).
  const leaveGuild = async () => {
    if (!confirm(t("uiGuildDetail.leaveConfirm"))) return;
    let failure: string | null = null;
    const { error } = await supabase.rpc("leave_guild" as never, { p_guild_id: guild.id } as never);
    if (error && /subscription_running/.test(error.message ?? "")) {
      const res = await callFunction<{ status: string }>("guild-leave", { guild_id: guild.id });
      if (res.error) failure = res.error.code ?? "failed";
    } else if (error) {
      failure = /is_referent/.test(error.message ?? "") ? "is_referent" : "failed";
    }
    if (failure) {
      toast({
        title: t("uiGuildDetail.leaveFailed"),
        description: failure === "is_referent" ? t("uiGuildDetail.leaveIsReferent") : undefined,
        variant: "destructive",
      });
      return;
    }
    qc.invalidateQueries({ queryKey: ["guild", id] });
    qc.invalidateQueries({ queryKey: ["guild-members-profiles", id] });
    qc.invalidateQueries({ queryKey: ["guild-membership", id] });
    qc.invalidateQueries({ queryKey: ["guild-dues-in-order", id] });
    toast({ title: t("uiGuildDetail.leftGuild") });
  };

  const createGuildService = async () => {
    if (!svcTitle.trim()) return;
    const { error } = await supabase.from("services").insert({
      title: svcTitle.trim(), description: svcDesc.trim() || null,
      provider_guild_id: guild.id, duration_minutes: Number(svcDuration) || 60,
      price_amount: Number(svcPrice) || 0, price_currency: "EUR",
      online_location_type: svcLocationType, is_active: true, image_url: svcImageUrl || null,
      is_draft: svcDraft,
      owner_type: "GUILD", owner_id: guild.id,
    } as any);
    if (error) { toast({ title: t("uiGuildDetail.failedToCreateService"), variant: "destructive" }); return; }
    notifyEntityFollowersAndMembers({
      entityType: "GUILD", entityId: guild.id, entityName: guild.name,
      actorUserId: currentUser.id, notifType: "FOLLOWED_ENTITY_NEW_SERVICE",
      // Texte traduit chez chaque destinataire (notifText), pas une phrase anglaise écrite en dur.
      text: notifText("guildNewService", { service: svcTitle.trim(), guild: guild.name }),
      deepLinkUrl: `/guilds/${guild.id}?tab=work`,
    });
    qc.invalidateQueries({ queryKey: ["services-for-guild", id] });
    setSvcTitle(""); setSvcDesc(""); setSvcDuration("60"); setSvcPrice("0");
    setSvcLocationType(OnlineLocationType.JITSI); setSvcImageUrl(undefined); setSvcDraft(false);
    setCreateSvcOpen(false);
    toast({ title: t("uiGuildDetail.guildServiceCreated") });
  };

  const openEditGuildService = (svc: any) => {
    setEditSvcId(svc.id);
    setSvcTitle(svc.title);
    setSvcDesc(svc.description || "");
    setSvcDuration(String(svc.duration_minutes ?? 60));
    setSvcPrice(String(svc.price_amount ?? 0));
    setSvcLocationType(svc.online_location_type || OnlineLocationType.JITSI);
    setSvcImageUrl(svc.image_url || undefined);
    setSvcDraft(!!svc.is_draft);
    setCreateSvcOpen(true);
  };

  const updateGuildService = async () => {
    if (!editSvcId || !svcTitle.trim()) return;
    const { error } = await supabase.from("services").update({
      title: svcTitle.trim(), description: svcDesc.trim() || null,
      duration_minutes: Number(svcDuration) || 60,
      price_amount: Number(svcPrice) || 0,
      online_location_type: svcLocationType, image_url: svcImageUrl || null,
      is_draft: svcDraft,
    }).eq("id", editSvcId);
    if (error) { toast({ title: t("uiGuildDetail.failedToUpdateService"), variant: "destructive" }); return; }
    qc.invalidateQueries({ queryKey: ["services-for-guild", id] });
    setSvcTitle(""); setSvcDesc(""); setSvcDuration("60"); setSvcPrice("0");
    setSvcLocationType(OnlineLocationType.JITSI); setSvcImageUrl(undefined); setSvcDraft(false);
    setEditSvcId(null); setCreateSvcOpen(false);
    toast({ title: t("uiGuildDetail.guildServiceUpdated") });
  };

  return (
    <>
      {guild.is_deleted && !readOnly && <DeletedEntityBanner table="guilds" id={guild.id} queryKey={["guild", guild.id]} />}
      <GuestOnboardingAssistant open={authPromptOpen} onOpenChange={setAuthPromptOpen} actionLabel={authPromptAction} />


      <Button variant="ghost" size="sm" onClick={() => navigate(-1)} className="mb-4" data-preview-allowed="">
        <ArrowLeft className="h-4 w-4 mr-1" /> {t("uiGuildDetail.back")}
      </Button>

      {guild.is_draft && <DraftBanner />}
      {/* Ces bandeaux lisent avec la session de la personne : pas en aperçu public. */}
      {!publicPreview && <AutoGuildBanner guild={guild} isLoggedIn={isLoggedIn} />}
      {!publicPreview && <IntegrationOrigin entityType="GUILD" entityId={guild.id}
        canConfirm={!readOnly && isLoggedIn && guild.created_by_user_id !== currentUser.id && (isMember || isGlobalAdminView)} />}
      {!publicPreview && <EntityEditSuggestions entityType="GUILD" entityId={guild.id} current={guild as Record<string, unknown>} canDecide={isAdmin} entityQueryKey={["guild", id]} />}

      {guild.banner_url && (
        <div className="w-full h-40 md:h-56 rounded-xl overflow-hidden mb-6">
          <img src={guild.banner_url} alt="" className="w-full h-full object-cover" />
        </div>
      )}

      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mb-8">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 mb-3">
          {guild.logo_url && <img src={guild.logo_url} className="h-12 w-12 sm:h-16 sm:w-16 rounded-xl" alt="" />}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="font-display text-2xl sm:text-3xl font-bold truncate">{trName}</h1>
              {guild.is_approved ? <CheckCircle className="h-5 w-5 text-primary shrink-0" /> : isAdmin && <Badge variant="outline" className="text-xs shrink-0"><AlertCircle className="h-3 w-3 mr-1" /> {t("guildHeader.awaitingModeration")}</Badge>}
            </div>
            <div className="flex items-center gap-2 text-sm text-muted-foreground mt-1">
              <Badge variant="secondary" className="capitalize">{translateEntityType(guild.type || "guild", t)}</Badge>
              <span>{t("guildHeader.createdBy")} <Link to={`/users/${creator?.user_id}`} className="text-primary hover:underline">{creator?.name}</Link></span>
            </div>
          </div>
          {/* En aperçu, aucun bouton d'action : on regarde, on n'agit pas au nom d'un autre. */}
          {/* Une ligne qui passe à la ligne, alignée à droite (audit design du 26/12) : la colonne de 4 à 6 boutons repoussait les onglets. */}
          {!readOnly && <div className="flex flex-row flex-wrap items-center gap-2 sm:justify-end sm:max-w-[55%]">
              <Button size="sm" variant="outline" disabled={followState.locked} aria-pressed={followState.checked} className={followState.locked ? "disabled:opacity-100" : undefined} onClick={() => requireAuth("follow this guild", toggleFollow)}>
                {followState.locked ? <CheckCircle className="h-4 w-4 mr-1 text-primary" /> : <Heart className={`h-4 w-4 mr-1 ${isFollowing ? "fill-current" : ""}`} />}
                {followState.locked ? t("common.followed") : isFollowing ? t("common.unfollow") : t("common.follow")}
              </Button>
              {/* Guilde à cotisation : une seule entrée, « Adhérer », qui mène à la carte de cotisation (décision de PA du 2026-12-11). */}
              {!isMember && duesMode !== "none" && (
                <Button size="sm" onClick={openDues}>
                  <CreditCard className="h-4 w-4 mr-1" /> {t("guildHeader.adhere")}
                </Button>
              )}
              {/* Guilde à cotisation : une invitation reçue s'accepte quand même (sans invitation, rien ne s'affiche ici). */}
              {!isMember && duesMode !== "none" && isLoggedIn && (
                <EntityJoinButton entityType="guild" entityId={guild.id} entityName={guild.name} joinPolicy={guild.join_policy || "OPEN"} applicationQuestions={[]} currentUserId={currentUser.id} onlyWithInvitation onJoined={() => { qc.invalidateQueries({ queryKey: ["guild", id] }); qc.invalidateQueries({ queryKey: ["guild-members-profiles", id] }); }} />
              )}
              {!isMember && duesMode === "euros" && (
                <Button size="sm" variant="outline" asChild>
                  <Link to={`/rejoindre/${guild.id}`}><Building2 className="h-4 w-4 mr-1" /> {t("guildHeader.registerOrganisation")}</Link>
                </Button>
              )}
              {!isMember && duesMode === "none" && (
                isLoggedIn ? (
                  <div className="flex flex-col gap-1 sm:items-stretch [&>button]:w-full">
                    <EntityJoinButton entityType="guild" entityId={guild.id} entityName={guild.name} joinPolicy={guild.join_policy || "OPEN"} applicationQuestions={(guild.application_questions as string[]) || []} currentUserId={currentUser.id} currentUserName={currentUser.name} onJoined={() => { qc.invalidateQueries({ queryKey: ["guild", id] }); qc.invalidateQueries({ queryKey: ["guild-members-profiles", id] }); }} />
                  </div>
                ) : (
                  <Button size="sm" onClick={() => requireAuth("join this guild")}>
                    <Users className="h-4 w-4 mr-1" /> {t("guildHeader.join")}
                  </Button>
                )
              )}
              {isMember && !isAdmin && <Button size="sm" variant="ghost" onClick={leaveGuild}><UserMinus className="h-4 w-4 mr-1" /> {t("guildHeader.leave")}</Button>}
              {isAdmin && <Button size="sm" variant="outline" asChild><Link to={`/guilds/${guild.id}/settings`}><Settings className="h-4 w-4 mr-1" /> {t("guildHeader.settings")}</Link></Button>}
              {isAdmin && <InviteLinkButton entityType="guild" entityId={guild.id} entityName={guild.name} />}
              <EntityMoreActions
                share={{ entityType: "guild", entityId: guild.id, entityName: guild.name }}
                trust={isLoggedIn ? { targetNodeType: TrustNodeType.GUILD, targetNodeId: guild.id, targetName: guild.name, contextGuildId: guild.id } : undefined}
                report={isLoggedIn ? { targetType: ReportTargetType.GUILD, targetId: guild.id } : undefined}
              />
            </div>}
        </div>
        <div className="flex flex-wrap gap-1.5 mt-3">
          {topics.map((topic: any) => <Link key={topic.id} to={`/topics/${topic.slug}`}><Badge variant="secondary" className="text-xs cursor-pointer hover:bg-secondary/80"><Hash className="h-3 w-3 mr-0.5" />{translateTopicName(topic.name, t)}</Badge></Link>)}
          {territories.map((t: any) => <Link key={t.id} to={`/territories/${t.id}`} className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"><Badge variant="outline" className="text-xs cursor-pointer hover:bg-accent hover:text-accent-foreground"><MapPin className="h-3 w-3 mr-0.5" />{t.name}</Badge></Link>)}
        </div>
        <div className="mt-3">
          <SocialLinksDisplay data={{ websiteUrl: guild.website_url, twitterUrl: guild.twitter_url, linkedinUrl: guild.linkedin_url, instagramUrl: guild.instagram_url }} />
        </div>
        {isAdmin && <GuildFirstSteps guild={guild as any} hasTerritory={territories.length > 0} />}
      </motion.div>

      {!readOnly && <SectionBanner {...HINTS.banners.guildFirst} />}
      <Tabs value={activeTab} onValueChange={(v) => {
        if (!isLoggedIn && !GUILD_GUEST_TABS.includes(v)) {
          // En aperçu public, on dit ce qu'il se passerait (un visiteur doit se connecter), sans ouvrir l'inscription.
          if (publicPreview) { toast({ title: t("viewAs.guestBlocked") }); return; }
          setAuthPromptAction("explore this guild"); setAuthPromptOpen(true); return;
        }
        setActiveTab(v);
      }}>
        <div className="flex items-center gap-1">
          <TabsList>
            <TabsTrigger value="overview"><Shield className="h-3.5 w-3.5 mr-1" /> {t("entityTabs.about")}</TabsTrigger>
            <TabsTrigger value="work"><Compass className="h-3.5 w-3.5 mr-1" /> {t("guildActivity.mainTabs.work")}</TabsTrigger>
            {/* Studio IA juste après Travail, pour les membres (décision de PA, audit UX du 28/12) : il était le dernier. */}
            {mainTabs.includes("ai") && (
              <TabsTrigger value="ai"><Bot className="h-3.5 w-3.5 mr-1" /> {t("guildActivity.more.aiStudio")}</TabsTrigger>
            )}
            <TabsTrigger value="network"><Users className="h-3.5 w-3.5 mr-1" /> {isLoggedIn || publicMemberCount !== undefined ? t("guildActivity.mainTabs.network", { count: (isLoggedIn ? members.length + network.people.length : publicMemberCount ?? 0) + network.structureCount }) : t("guildActivity.mainTabs.networkPlain")}</TabsTrigger>
            {mainTabs.includes("methodologies") && (
              <TabsTrigger value="methodologies"><BookOpen className="h-3.5 w-3.5 mr-1" /> {t("guildActivity.mainTabs.methodologies")}</TabsTrigger>
            )}
            {mainTabs.includes("activity") && (
              <TabsTrigger value="activity"><MessageCircle className="h-3.5 w-3.5 mr-1" /> {t("guildActivity.mainTabs.activity")}</TabsTrigger>
            )}
          </TabsList>

          {/* ─── Contextual More Menu (navigation seulement : utilisable en aperçu) ─── */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="h-9 px-2.5" data-preview-allowed="">
                <MoreHorizontal className="h-4 w-4" />
                <span className="ml-1 text-sm">{t("guildActivity.more.trigger")}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" data-preview-allowed="">
              <DropdownMenuItem onClick={() => setActiveTab("ovn")}>
                <Network className="h-4 w-4 mr-2" /> {t("guildActivity.more.contributionLedger")}
              </DropdownMenuItem>
              {moreItems.includes("contribution-map") && (
                <DropdownMenuItem onClick={() => setActiveTab("contribution-map")}>
                  <Network className="h-4 w-4 mr-2" /> {t("guildActivity.more.valueMap")}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => setActiveTab("living")}>
                <Leaf className="h-4 w-4 mr-2" /> {t("guildActivity.more.ecosystem")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setActiveTab("graph")}>
                <Compass className="h-4 w-4 mr-2" /> {t("guildActivity.more.graph")}
              </DropdownMenuItem>
              {moreItems.includes("settings") && (
                <>
                  <DropdownMenuItem asChild>
                    <Link to={`/guilds/${guild.id}/settings`}><Settings className="h-4 w-4 mr-2" /> {t("guildActivity.more.settings")}</Link>
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* ═══════════ OVERVIEW TAB ═══════════ */}
        <TabsContent value="overview" className="mt-6 space-y-6">
          {/* Ce qui manque encore, avec une proposition (PA, 2026-12-14). */}
          <EntityCompletionPanel type="GUILD" id={guild.id} name={guild.name} description={guild.description}
            imageUrl={guild.logo_url} websiteUrl={guild.website_url} canEdit={isAdmin} />
          {guild.description && (
            <div>
              <h3 className="font-display font-semibold mb-2">{t("uiGuildDetail.about")}</h3>
              <div className="rounded-xl border border-border bg-card/50 p-4">
                {descriptionPublic ? (
                  <p className="text-sm text-foreground/80 leading-relaxed whitespace-pre-line">{trDesc}</p>
                ) : (
                  <GuestContentGate blur previewText={trDesc || ""} previewSentences={3}>
                    <p className="text-sm text-foreground/80 leading-relaxed whitespace-pre-line">{trDesc}</p>
                  </GuestContentGate>
                )}
              </div>
            </div>
          )}

          {recentQuests.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-display font-semibold">{t("guildOverview.recentQuests")}</h3>
                <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => setActiveTab("work")}>{t("guildOverview.seeAll")}</Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {recentQuests.map((q: any) => <QuestThumbnail key={q.id} quest={q} hosts={recentHosts?.[q.id]} />)}
              </div>
            </div>
          )}

          {/* Ces blocs lisent avec la session de la personne : pas en aperçu public (src/lib/viewAs.ts). */}
          {!publicPreview && (
            <>
              <NewsSection scope="guild" id={guild.id} limit={3} title={t("guildOverview.latestNews")}
                seeAllTo={isMember || ((fc as any).discussionTab && (fc as any).discussionAccess === "public") ? `/guilds/${guild.id}?tab=news` : undefined} />

              <GuildMemberSectors guildId={guild.id} />
              {/* Méthodologies que la guilde publie ou utilise ; rien quand il n'y en a pas. */}
              <EntityMethodologies entityType="GUILD" entityId={guild.id} entityName={guild.name} canCreate={isAdmin}
                limit={GUILD_METHODOLOGIES_OVERVIEW} onSeeAll={() => setActiveTab("methodologies")} />
            </>
          )}

          {/* Seulement les besoins des quêtes de la guilde (get_opportunities) ; quand il n'y en a aucun, les admins
              voient d'où elles viennent, les autres rien. */}
          {currentUser.id && (
            <OpportunitiesPanel guildId={guild.id} guildEmpty={isAdmin ? (
              <p className="rounded-xl border border-dashed border-border px-4 py-3 text-sm text-muted-foreground">
                {t("matchOpportunities.guildEmpty")}{" "}
                <Button variant="link" size="sm" className="h-auto p-0 align-baseline" onClick={() => setActiveTab("work")}>
                  {t("matchOpportunities.guildEmptyAction")}
                </Button>
              </p>
            ) : null} />
          )}
          {isAdmin && <HiddenOpportunitiesHint counts={capabilitiesToConfirm} />}
          {isAdmin && (
            <div id={GUILD_CAPABILITIES_ANCHOR} className="scroll-mt-24">
              <CapabilitiesPanel ownerType="guild" ownerId={guild.id} canManage hiddenOpportunities={capabilitiesToConfirm} />
            </div>
          )}

          <div>
            <h3 className="font-display font-semibold mb-2">{t("uiGuildDetail.details")}</h3>
            <div className="rounded-xl border border-border bg-card/50 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">{t("uiGuildDetail.membershipPolicy")}</span>
                <Badge variant={guild.join_policy === "OPEN" ? "default" : guild.join_policy === "INVITE_ONLY" ? "destructive" : "secondary"} className="text-xs">
                  {t(`uiGuildDetail.joinPolicy.${guild.join_policy || "OPEN"}`, { defaultValue: (guild.join_policy || "OPEN").replace(/_/g, " ").toLowerCase() })}
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">{t("uiGuildDetail.type")}</span>
                <Badge variant="outline" className="capitalize text-xs">{translateEntityType(guild.type || "guild", t)}</Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">{t("uiGuildDetail.founder")}</span>
                {creator ? (
                  <Link to={`/users/${creator.user_id}`} className="flex items-center gap-1.5 text-sm font-medium hover:text-primary transition-colors">
                    <Avatar className="h-5 w-5"><AvatarImage src={creator.avatar_url ?? undefined} /><AvatarFallback className="text-[11px]">{creator.name?.[0]}</AvatarFallback></Avatar>
                    {creator.name}
                  </Link>
                ) : <span className="text-sm text-muted-foreground">—</span>}
              </div>
              {(() => {
                const admins = members.filter((m: any) => m.role === "ADMIN");
                if (admins.length === 0) return null;
                return (
                  <div>
                    <span className="text-sm text-muted-foreground block mb-1.5">{t("uiGuildDetail.admins")}</span>
                    <div className="flex flex-wrap gap-2">
                      {admins.map((m: any) => (
                        <Link key={m.id} to={`/users/${m.user_id}`} className="flex items-center gap-1.5 rounded-full border border-border bg-muted/50 px-2.5 py-1 text-xs font-medium hover:border-primary/30 transition-colors">
                          <Avatar className="h-4 w-4"><AvatarImage src={m.user?.avatar_url} /><AvatarFallback className="text-[11px]">{m.user?.name?.[0]}</AvatarFallback></Avatar>
                          {m.user?.name}
                        </Link>
                      ))}
                    </div>
                  </div>
                );
              })()}
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">{t("uiGuildDetail.created")}</span>
                <span className="text-sm">{guild.created_at && !isNaN(new Date(guild.created_at).getTime()) ? formatDistanceToNow(new Date(guild.created_at), { addSuffix: true }) : "—"}</span>
              </div>
            </div>
          </div>

          {/* Governance Model Card : parle de contributions pondérées, donc d'économie interne. */}
          {!hideEconomy && (() => {
            const govModels: Record<string, { label: string; description: string }> = {
              "1h1v": { label: t("uiGuildDetail.1Human1Vote"), description: t("uiGuildDetail.equalEveryMemberHasOneVote") },
              soft_log: { label: t("uiGuildDetail.softLogarithmic"), description: t("uiGuildDetail.logarithmicSoftContributionsInfluenceVotesBut") },
              strong_log: { label: t("uiGuildDetail.logarithmicStrong"), description: t("uiGuildDetail.logarithmicStrongContributionsHaveMoreInfluence") },
              pure_pct: { label: t("uiGuildDetail.proportional"), description: t("uiGuildDetail.proportionalVotingPowerDirectlyMirrorsContribution") },
            };
            const model = (guild as any).governance_model ?? "1h1v";
            const info = govModels[model] ?? govModels["1h1v"];
            return (
              <div className="rounded-xl border border-border bg-card/50 p-4">
                <h3 className="font-display font-semibold mb-2 text-sm flex items-center gap-1.5">
                  <Vote className="h-4 w-4" /> {t("uiGuildDetail.governanceModel")}
                </h3>
                <div className="flex items-start gap-3">
                  <Badge variant="outline" className="text-xs shrink-0">{info.label}</Badge>
                  <p className="text-xs text-muted-foreground">{info.description}</p>
                </div>
              </div>
            );
          })()}

          <div className={`grid gap-4 grid-cols-2 md:grid-cols-3 ${hideEconomy ? "lg:grid-cols-4" : "lg:grid-cols-7"}`}>
            {!publicPreview && <EntityFollowersCount entityId={guild.id} entityType="GUILD" />}
            {(isLoggedIn || publicMemberCount !== undefined) && <button onClick={() => setActiveTab("network")} className="rounded-lg border border-border bg-card p-4 text-center hover:border-primary/30 transition-all cursor-pointer"><p className="text-2xl font-bold text-primary">{isLoggedIn ? members.length : publicMemberCount}</p><p className="text-sm text-muted-foreground">{t("uiGuildDetail.members")}</p></button>}
            <button onClick={() => setActiveTab("work")} className="rounded-lg border border-border bg-card p-4 text-center hover:border-primary/30 transition-all cursor-pointer"><p className="text-2xl font-bold text-primary">{quests.length}</p><p className="text-sm text-muted-foreground">{t("uiGuildDetail.quests")}</p></button>
            <button onClick={() => setActiveTab("work")} className="rounded-lg border border-border bg-card p-4 text-center hover:border-primary/30 transition-all cursor-pointer"><p className="text-2xl font-bold text-primary">{services.length}</p><p className="text-sm text-muted-foreground">{t("uiGuildDetail.services")}</p></button>
            {!hideEconomy && <>
            <div className="rounded-lg border border-border bg-card p-4 text-center">
              <p className="text-2xl font-bold text-primary flex items-center justify-center gap-1"><Wallet className="h-5 w-5" />{guild.credits_balance ?? 0}</p>
              <p className="text-sm text-muted-foreground">{t("uiGuildDetail.guildWallet")}</p>
            </div>
            <div className="rounded-lg border border-border bg-card p-4 text-center">
              <p className="text-2xl font-bold text-warning-foreground flex items-center justify-center gap-1">🟡 {Math.round(membersCTGSum)}</p>
              <p className="text-sm text-muted-foreground">{t("uiGuildDetail.membersCtg")}</p>
            </div>
            {!publicPreview && <GuildCTGStat guildId={guild.id} />}
            </>}
          </div>

          {!publicPreview && <HighlightedPostsTiles guildId={guild.id} onViewAll={() => setActiveTab("activity")} />}
          {/* La carte de cotisation lit avec la session de la personne : pas en aperçu public. */}
          {!publicPreview && (
            <div id={DUES_ANCHOR} className="scroll-mt-24">
              {(guild as any).euro_membership_enabled
                ? <GuildEuroMembershipCard guild={guild} />
                : <GuildMembershipCard guild={guild} />}
            </div>
          )}
          {publicPreview && <PreviewOmitted />}
          {network.structureCount > 0 && (
            <button onClick={() => setActiveTab("network")} className="flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-3 text-sm hover:border-primary/30 transition-all">
              <Network className="h-4 w-4 text-primary" />
              {t("guildNetwork.tile", { count: network.structureCount })}
            </button>
          )}
        </TabsContent>

        {/* ═══════════ NETWORK TAB (structures, people, trust) ═══════════ */}
        <TabsContent value="network" className="mt-6 space-y-8">
          {/* Admin tools */}
          {isAdmin && (
            <>
              <EntityApplicationsTab entityType="guild" entityId={guild.id} currentUserId={currentUser.id} />
              <div className="flex justify-end">
                <BroadcastMessageDialog
                  recipientIds={members.filter((m: any) => m.user_id !== currentUser.id).map((m: any) => m.user_id)}
                  recipientCount={members.filter((m: any) => m.user_id !== currentUser.id).length}
                  guildId={guild.id}
                  guildName={guild.name}
                />
              </div>
            </>
          )}

          {/* Structures: carrying organisation, network members, partners, territorial support */}
          {!publicPreview && <GuildNetworkStructures guildId={guild.id} isAdmin={isAdmin} sections={network.sections} />}

          {/* People: members, then people of the guild's quests */}
          <section className="space-y-3">
            <h3 className="font-display font-semibold flex items-center gap-1.5">
              <Users className="h-4 w-4 text-primary" /> {t("guildNetwork.people")}
              {isLoggedIn && <span className="text-sm font-normal text-muted-foreground">({members.length + network.people.length})</span>}
            </h3>

            {!isLoggedIn && (
              <p className="text-sm text-muted-foreground">
                {t("uiGuildDetail.membersGuest")}{" "}
                <Link to={`/login?redirect=${encodeURIComponent(`/guilds/${guild.id}`)}`} className="text-primary hover:underline">{t("uiGuildDetail.membersGuestLogin")}</Link>
              </p>
            )}

            {/* Members grid */}
            <div className="grid gap-3 md:grid-cols-2">
              {members.map((m: any) => {
                const userRoles = getRolesForUser(m.user_id);
                return (
                  <div key={m.id} className="flex items-center gap-3 rounded-lg border border-border bg-card p-3 hover:border-primary/30 transition-all">
                    <Link to={`/users/${m.user_id}`} className="flex items-center gap-3 flex-1 min-w-0">
                      <Avatar className="h-10 w-10"><AvatarImage src={m.user?.avatar_url} /><AvatarFallback>{m.user?.name?.[0]}</AvatarFallback></Avatar>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium">{m.user?.name}</p>
                        <div className="flex items-center gap-1 flex-wrap mt-0.5">
                          <span className="text-xs text-muted-foreground capitalize">{(m.role || "member").toLowerCase()}</span>
                          <GuildAdherentBadge guild={guild} userId={m.user_id} />
                          {userRoles.map((r) => (
                            <Badge key={r.id} variant="secondary" className="text-[11px] px-1.5 py-0" style={{ backgroundColor: r.color + "22", color: r.color, borderColor: r.color + "44" }}>
                              {r.name}
                            </Badge>
                          ))}
                        </div>
                      </div>
                      {(m.user?.xp ?? 0) > 0 && (
                        <XpLevelBadge level={computeLevelFromXp(m.user?.xp ?? 0)} xp={m.user?.xp} compact />
                      )}
                      <span className="text-xs text-muted-foreground shrink-0">{t("uiGuildDetail.joined")} {m.joined_at && !isNaN(new Date(m.joined_at).getTime()) ? formatDistanceToNow(new Date(m.joined_at), { addSuffix: true }) : t("uiGuildDetail.recently")}</span>
                    </Link>
                    {isAdmin && m.user_id !== currentUser.id && (
                      <SendOfficialMessageDialog
                        recipientUserId={m.user_id}
                        recipientName={m.user?.name || "User"}
                        senderType="guild"
                        guildId={guild.id}
                        guildName={guild.name}
                      />
                    )}
                  </div>
                );
              })}
            </div>

            <GuildQuestPeople people={network.people} />
          </section>

          {/* Trust overview integrated ; pas en aperçu public (lecture avec la session de la personne) */}
          {!publicPreview && <TrustTab nodeType={TrustNodeType.GUILD} nodeId={guild.id} />}

          {/* Top trusted members */}
          {!publicPreview && (
            <TopTrustedMembers
              memberIds={memberUserIds}
              relevantTags={(guild.guild_topics || []).map((gt: any) => gt.topics?.name).filter(Boolean)}
            />
          )}
          {publicPreview && <PreviewOmitted />}
        </TabsContent>

        {/* ═══════════ WORK TAB (Quests + Services + Events; partners live in the Network tab) ═══════════ */}
        <TabsContent value="work" className="mt-6 space-y-6">
          {/* Quests section */}
          <section>
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display font-semibold flex items-center gap-2"><Compass className="h-4 w-4 text-primary" /> {t("uiGuildDetail.quests2")}{quests.length})</h3>
              {isMember && !readOnly && (
                <div className="flex items-center gap-2">
                  <Button size="sm" asChild>
                    <Link to={`/guilds/${guild.id}/quests/new`}><Plus className="h-4 w-4 mr-1" /> {t("uiGuildDetail.newQuest")}</Link>
                  </Button>
                  <PlanLimitBadge freeRemaining={limits.freeQuestsRemaining} limitReached={limits.questLimitReached} xpCost={limits.extraQuestCost} itemLabel="quest" />
                </div>
              )}
            </div>
            {!readOnly && <PendingSiteQuests guildId={guild.id} isAdmin={isAdmin} />}
            {!readOnly && <PendingAffiliationRequests entityType="GUILD" entityId={guild.id} isAdmin={isAdmin} />}
            {!isLoggedIn && quests.some((q: any) => q.pinned_at) && (
              <div className="rounded-lg border border-warning/30 bg-warning/5 p-3 text-xs text-warning-foreground mb-3">
                {t("uiGuildDetail.showingFeaturedQuestsOnly")} <button className="underline font-medium" onClick={() => { setAuthPromptAction("explore all quests"); setAuthPromptOpen(true); }}>{t("uiGuildDetail.signUp")}</button> {t("uiGuildDetail.toSeeThemAll")}
              </div>
            )}
            <EntityQuestsFilters quests={isLoggedIn ? quests : quests.filter((q: any) => q.pinned_at)}>
              {(filtered, viewMode) => (
                <>
                  {filtered.length === 0 && (
                    isLoggedIn
                      ? <EmptyHint {...HINTS.empty.guildQuests} persona={persona} />
                      : <p className="text-sm text-muted-foreground text-center py-6">{t("uiGuildDetail.noFeaturedQuestsYet")} <button className="underline" onClick={() => { setAuthPromptAction("explore all quests"); setAuthPromptOpen(true); }}>{t("uiGuildDetail.signUp")}</button> {t("uiGuildDetail.toSeeAllQuests")}</p>
                  )}
                  <div className={viewMode === "grid" ? "grid gap-3 sm:grid-cols-2 lg:grid-cols-3" : "space-y-3"}>
                    {filtered.map((q: any) => (
                      <div key={q.id} className="relative">
                        <Link to={`/quests/${q.id}`} className="block rounded-lg border border-border bg-card hover:border-primary/30 transition-all overflow-hidden">
                          {q.cover_image_url && <div className={viewMode === "grid" ? "h-28 w-full" : "h-32 w-full"}><img src={q.cover_image_url} alt="" className="w-full h-full object-cover" /></div>}
                          <div className="p-4">
                            <div className="flex items-center justify-between gap-2"><h4 className="font-display font-semibold truncate">{q.title}</h4><Badge className="bg-primary/10 text-primary border-0 shrink-0">{q.reward_xp} XP</Badge></div>
                            {viewMode === "list" && <p className="text-sm text-muted-foreground line-clamp-1 mt-1">{q.description}</p>}
                            <div className="flex items-center gap-2 mt-2"><Badge variant="outline" className="text-xs">{t(`questStatus.${q.status || "OPEN"}`, { defaultValue: (q.status || "open").toLowerCase().replace(/_/g, " ") })}</Badge>{q.monetization_type && <Badge variant="secondary" className="text-xs">{t(`questMonetization.${q.monetization_type}`, { defaultValue: q.monetization_type.toLowerCase() })}</Badge>}{(q as any)._subtasks && (q as any)._subtasks.total > 0 && <Badge variant="secondary" className="text-[11px] gap-0.5"><ListChecks className="h-3 w-3" />{(q as any)._subtasks.done}/{(q as any)._subtasks.total}</Badge>}</div>
                          </div>
                        </Link>
                        {isAdmin && (
                          <div className="absolute top-2 right-2 bg-background/80 backdrop-blur rounded-md">
                            <QuestStarButton
                              questId={q.id}
                              pinned={!!q.pinned_at}
                              scope="entity"
                              invalidateKeys={[["quests-for-guild", id]]}
                            />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </EntityQuestsFilters>
          </section>

          {/* Needs of the guild's quests, with who has the skills for them */}
          <GuildQuestNeeds guildId={guild.id} quests={isLoggedIn ? quests : quests.filter((q: any) => q.pinned_at)} />

          {/* What the guild's quests have and can share, and what their members bring */}
          <GuildQuestResources guildId={guild.id} quests={isLoggedIn ? quests : quests.filter((q: any) => q.pinned_at)} />

          {/* Services section */}
          <section>
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display font-semibold flex items-center gap-2"><Briefcase className="h-4 w-4 text-primary" /> {t("uiGuildDetail.services2")}{services.length})</h3>
              {isMember && !readOnly && (
                <Dialog open={createSvcOpen} onOpenChange={setCreateSvcOpen}>
                  <DialogTrigger asChild><Button size="sm"><Plus className="h-4 w-4 mr-1" /> {t("uiGuildDetail.newService")}</Button></DialogTrigger>
                  <DialogContent>
                    <DialogHeader><DialogTitle>{editSvcId ? t("uiGuildDetail.editService") : t("uiGuildDetail.createGuildService")}</DialogTitle></DialogHeader>
                    <div className="space-y-4 mt-2">
                      <div><label className="text-sm font-medium mb-1 block">{t("uiGuildDetail.title")}</label><Input value={svcTitle} onChange={e => setSvcTitle(e.target.value)} placeholder={t("uiGuildDetail.eGCoachingSession")} maxLength={120} /></div>
                      <div><label className="text-sm font-medium mb-1 block">{t("uiGuildDetail.description")}</label><Textarea value={svcDesc} onChange={e => setSvcDesc(e.target.value)} maxLength={500} className="resize-none" /></div>
                      <ImageUpload label={t("uiGuildDetail.imageOptional")} currentImageUrl={svcImageUrl} onChange={setSvcImageUrl} aspectRatio="16/9" />
                      <div className="grid grid-cols-2 gap-3">
                        <div><label className="text-sm font-medium mb-1 block">{t("uiGuildDetail.durationMin")}</label><Input type="number" value={svcDuration} onChange={e => setSvcDuration(e.target.value)} min={15} max={480} /></div>
                        <div><label className="text-sm font-medium mb-1 block">{t("uiGuildDetail.price")}</label><Input type="number" value={svcPrice} onChange={e => setSvcPrice(e.target.value)} min={0} step={5} /></div>
                      </div>
                      <div>
                        <label className="text-sm font-medium mb-1 block">{t("uiGuildDetail.locationType")}</label>
                        <Select value={svcLocationType} onValueChange={v => setSvcLocationType(v as OnlineLocationType)}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value={OnlineLocationType.JITSI}>Jitsi</SelectItem>
                            <SelectItem value={OnlineLocationType.ZOOM}>{t("uiGuildDetail.zoom")}</SelectItem>
                            <SelectItem value={OnlineLocationType.OTHER}>{t("uiGuildDetail.other")}</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="flex items-center justify-between"><label className="text-sm font-medium">{t("uiGuildDetail.saveAsDraft")}</label><Switch checked={svcDraft} onCheckedChange={setSvcDraft} /></div>
                      <Button onClick={editSvcId ? updateGuildService : createGuildService} disabled={!svcTitle.trim()} className="w-full">{editSvcId ? t("uiGuildDetail.update") : t("uiGuildDetail.create")}</Button>
                    </div>
                  </DialogContent>
                </Dialog>
              )}
            </div>
            <ServicesList services={services} isAdmin={isAdmin} onToggleActive={async (svc: any) => {
              const { error } = await supabase.from("services").update({ is_active: !svc.is_active }).eq("id", svc.id);
              if (!error) { qc.invalidateQueries({ queryKey: ["services-for-guild", id] }); toast({ title: svc.is_active ? t("uiGuildDetail.servicePaused") : t("uiGuildDetail.serviceResumed") }); }
            }} onDelete={async (svc: any) => {
              const { error } = await supabase.from("services").update({ is_deleted: true, deleted_at: new Date().toISOString() }).eq("id", svc.id);
              if (!error) { qc.invalidateQueries({ queryKey: ["services-for-guild", id] }); toast({ title: t("uiGuildDetail.serviceDeleted") }); }
            }} />
          </section>

          {/* Events section */}
          {(fc as any).events && !publicPreview && (
            <section>
              <h3 className="font-display font-semibold flex items-center gap-2 mb-3"><CalendarDays className="h-4 w-4 text-primary" /> {t("uiGuildDetail.events")}</h3>
              <GuildEvents guildId={guild.id} guildName={guild.name} isMember={isMember} isAdmin={isAdmin}
                canCreate={!readOnly && guildDuesGate(guild as any, "events", { isAdmin, duesInOrder }) === "allowed"} />
            </section>
          )}
        </TabsContent>

        {/* ═══════════ ACTIVITY TAB (Discussions, Docs, Decisions, Rituals) ═══════════ */}
        <TabsContent value="methodologies" className="mt-6">
          {activeTab === "methodologies" && !publicPreview && (
            <Suspense fallback={<Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />}>
              <MethodologiesExplore bare guild={{ id: guild.id, name: guild.name, canCreate: isAdmin && !readOnly }} />
            </Suspense>
          )}
        </TabsContent>

        <TabsContent value="activity" className="mt-6">
          {publicPreview ? <PreviewOmitted /> : <HumanInteractionsCluster
            guild={guild}
            fc={fc}
            isAdmin={isAdmin}
            isMember={isMember}
            currentUser={currentUser}
            currentMembership={currentMembership}
            members={members}
            territories={territories}
            topics={topics}
            guildMembership={guildMembership}
            duesInOrder={duesInOrder}
            initialSub={requestedTab.section}
          />}
        </TabsContent>

        {/* ═══════════ MORE MENU PAGES (lus avec la session de la personne : pas en aperçu public) ═══════════ */}
        <TabsContent value="ovn" className="mt-6">
          {publicPreview ? <PreviewOmitted /> : <GuildOVNTab guildId={guild.id} guildName={guild.name} isMember={isMember} currentUserId={currentUser.id} />}
        </TabsContent>

        <TabsContent value="contribution-map" className="mt-6">
          {publicPreview ? <PreviewOmitted /> : <GuildContributionMap guildId={guild.id} />}
        </TabsContent>

        <TabsContent value="living" className="mt-6">
          {publicPreview ? <PreviewOmitted /> : <LivingTab linkedType="entity" linkedId={guild.id} />}
        </TabsContent>

        {isMember && (
          <TabsContent value="ai" className="mt-6">
            <AIStudioPanel guild={guild} isAdmin={isAdmin} isMember={isMember} />
          </TabsContent>
        )}

        <TabsContent value="graph" className="mt-6 -mx-3 sm:-mx-4">
          {publicPreview ? <PreviewOmitted /> : <GraphView centerType="guild" centerId={guild.id} height={700} />}
        </TabsContent>

      </Tabs>
      <PiContextSetter contextType="guild" contextId={id} />
    </>
  );
}
