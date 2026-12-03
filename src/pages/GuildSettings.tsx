import i18n from "@/i18n/config";
import { attachEmails } from "@/lib/profileEmails";
import { useParams, Link, useNavigate, useSearchParams } from "react-router-dom";
import { notifyEntityFollowersAndMembers } from "@/lib/notifyEntityActivity";
import { useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowLeft, Save, Trash2, UserPlus, ShieldCheck, Shield,
  Users, Briefcase, Settings, CreditCard, Pencil, Plus, Euro,
  Clock, Video, ToggleLeft, ToggleRight, Crown, Hash, MapPin, Tag,
  AlertCircle, Check, Loader2, ClipboardList, X, Handshake, Vote,
  ChevronUp, ChevronDown, Globe, Eye, EyeOff, ShoppingBag, Search, Plug, KeyRound, Coins,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Separator } from "@/components/ui/separator";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { PageShell } from "@/components/PageShell";
import { FrenchTextOverlay } from "@/components/onboarding/FrenchTextOverlay";
import { ImageUpload } from "@/components/ImageUpload";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useToast } from "@/hooks/use-toast";
import { GuildType, GuildMemberRole, OnlineLocationType, GuildJoinPolicy } from "@/types/enums";
import { AttachmentTargetType } from "@/types/enums";
import { AttachmentUpload, AttachmentList } from "@/components/AttachmentUpload";
import { formatDistanceToNow } from "date-fns";
import { SocialLinksEdit, normalizeUrl } from "@/components/SocialLinks";
import { EntityApplicationsTab } from "@/components/EntityApplicationsTab";
import { MembershipPolicyEditor } from "@/components/MembershipPolicyEditor";
import { supabase } from "@/integrations/supabase/client";
import { SearchableTagPicker } from "@/components/SearchableTagPicker";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { GuildAccessSettings } from "@/components/guild/GuildAccessSettings";
import { useTopics, useTerritories } from "@/hooks/useSupabaseData";

import { Label } from "@/components/ui/label";
import { LayoutGrid, FileText, CalendarDays, ListChecks, Puzzle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { AIWriterButton } from "@/components/AIWriterButton";
import { PartnershipsTab } from "@/components/partnership/PartnershipsTab";
import { UnitAvailabilityEditor } from "@/components/UnitAvailabilityEditor";
import { UnitWalletTab } from "@/components/UnitWalletTab";
import { GuildGiveBackReceived } from "@/components/giveback/GiveBackHistory";
import { GuildMembershipIncome } from "@/components/guild/GuildMembershipIncome";
import { UserSearchInput } from "@/components/UserSearchInput";
import { sendInviteNotification } from "@/lib/inviteNotification";
import { EntityRolesManager } from "@/components/EntityRolesManager";
import { GuildBadgesSettings } from "@/components/guild/GuildBadgesSettings";
import { useEntityRoles } from "@/hooks/useEntityRoles";
import { useNotifications } from "@/hooks/useNotifications";
import { SourceRoleTransfer } from "@/components/guild/SourceRoleTransfer";
import { WebVisibilityEditor } from "@/components/website/WebVisibilityEditor";
import { SiteCodeManager } from "@/components/website/SiteCodeManager";
import { FeedpointVisibilitySettings } from "@/components/website/FeedpointVisibilitySettings";
import { GuildMembershipSettingsPanel } from "@/components/guild/GuildMembershipSettingsPanel";
import { GuildJoinPageSettings } from "@/components/join/GuildJoinPageSettings";
import { GuildSolidarityCodes } from "@/components/guild/GuildSolidarityCodes";
import { GuildTransferOrders } from "@/components/guild/GuildTransferOrders";
import { GuildEuroPlansSettings } from "@/components/guild/GuildEuroPlansSettings";
import { GuildMembershipAdmin } from "@/components/guild/GuildMembershipAdmin";
import { GuildMcpTokensPanel } from "@/components/guild/GuildMcpTokensPanel";
import { GuildAgentSettingsPanel } from "@/components/guild/GuildAgentSettingsPanel";
import { ExitProtocolSettings } from "@/components/ocu/ExitProtocolSettings";
import { matchesSearch } from "@/lib/searchText";
import { guildSettingsSections, hidesInternalEconomy, type GuildSettingsTab } from "@/lib/guildSettingsSections";
import { territoryChanges } from "@/lib/guildTerritories";
import { EntityLinksPanel } from "@/components/links/EntityLinksPanel";
import { EntityMemberships } from "@/components/join/EntityMemberships";

// Libellés et icônes des pages ; leur rangement en rubriques est dans guildSettingsSections.
const TABS: { key: GuildSettingsTab; label: string; icon: typeof Shield }[] = [
  { key: "identity", get label() { return i18n.t("uiGuildSettings.identityProfile"); }, icon: Shield },
  { key: "features", get label() { return i18n.t("uiGuildSettings.features"); }, icon: Puzzle },
  { key: "governance", get label() { return i18n.t("uiGuildSettings.governance"); }, icon: Vote },
  { key: "membership", get label() { return i18n.t("uiGuildSettings.membershipPolicy"); }, icon: ClipboardList },
  { key: "membership-contributions", get label() { return i18n.t("uiGuildSettings.membershipContributions"); }, icon: Users },
  { key: "adherents", get label() { return i18n.t("guildSettings.tabs.adherents"); }, icon: Users },
  { key: "applications", get label() { return i18n.t("uiGuildSettings.applications"); }, icon: Users },
  { key: "members", get label() { return i18n.t("uiGuildSettings.membersRoles"); }, icon: Users },
  { key: "roles", get label() { return i18n.t("guildSettings.tabs.badges"); }, icon: Tag },
  { key: "services", get label() { return i18n.t("uiGuildSettings.services"); }, icon: Briefcase },
  { key: "services-display", get label() { return i18n.t("uiGuildSettings.servicesDisplay"); }, icon: Briefcase },
  { key: "availability", get label() { return i18n.t("uiGuildSettings.availability"); }, icon: CalendarDays },
  { key: "access", get label() { return i18n.t("uiGuildSettings.questAccessCoAdmins"); }, icon: KeyRound },
  { key: "defaults", get label() { return i18n.t("uiGuildSettings.questsPodsDefaults"); }, icon: Settings },
  { key: "partnerships", get label() { return i18n.t("guildSettings.tabs.partnerships"); }, icon: Handshake },
  { key: "seats", get label() { return i18n.t("guildSettings.tabs.seats"); }, icon: ClipboardList },
  { key: "documents", get label() { return i18n.t("uiGuildSettings.documents"); }, icon: Briefcase },
  { key: "accounting", get label() { return i18n.t("guildSettings.tabs.accounting"); }, icon: Coins },
  { key: "billing", get label() { return i18n.t("uiGuildSettings.unitWallet"); }, icon: CreditCard },
  { key: "website", get label() { return i18n.t("uiGuildSettings.website"); }, icon: Globe },
  { key: "mcp", get label() { return i18n.t("uiGuildSettings.mcpAgents"); }, icon: Plug },
  { key: "agent", get label() { return i18n.t("uiGuildSettings.aiAgent"); }, icon: Plug },
];

export default function GuildSettings() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const currentUser = useCurrentUser();

  const { data: guild, isLoading: guildLoading } = useQuery({
    queryKey: ["guild-settings", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("guilds")
        .select("*, guild_topics(topic_id), guild_territories(territory_id), guild_members(id, user_id, role, joined_at)")
        .eq("id", id!)
        .single();
      if (error) throw error;
      return data;
    },
    enabled: !!id,
  });

  const { data: isEntityAdmin, isLoading: adminLoading } = useQuery({
    queryKey: ["is-guild-admin", id, currentUser.id],
    enabled: !!id && !!currentUser.id,
    queryFn: async () => {
      const { data } = await (supabase as any).rpc("is_guild_admin", { _guild_id: id, _user_id: currentUser.id });
      return data === true;
    },
  });

  if (guildLoading || adminLoading) return <PageShell><FrenchTextOverlay><Loader2 className="h-6 w-6 animate-spin mx-auto mt-16" /></FrenchTextOverlay></PageShell>;
  if (!guild) return <PageShell><FrenchTextOverlay><p>{t("uiGuildSettings.guildNotFound")}</p></FrenchTextOverlay></PageShell>;

  const currentMembership = guild.guild_members?.find(
    (gm: any) => gm.user_id === currentUser.id
  );
  // Admin direct, ou admin d'une entité qui administre la guilde (règle de la base).
  if (currentMembership?.role !== "ADMIN" && guild.created_by_user_id !== currentUser.id && !isEntityAdmin) {
    return <PageShell><FrenchTextOverlay><p>{t("uiGuildSettings.youMustBeAnAdminOf")}</p></FrenchTextOverlay></PageShell>;
  }

  return <GuildSettingsInner guildId={guild.id} guild={guild} />;
}

function GuildSettingsInner({ guildId, guild }: { guildId: string; guild: any }) {
  const { t } = useTranslation();
  const currentUser = useCurrentUser();
  const { notifyGuildMemberAdded, notifyGuildRoleChanged } = useNotifications();
  const { toast } = useToast();
  const { getRolesForUser } = useEntityRoles("guild", guildId);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const activeTab = searchParams.get("tab") || "identity";
  const setActiveTab = (tab: string) => setSearchParams({ tab });
  const [showEconomy, setShowEconomy] = useState(false);
  const sections = guildSettingsSections(guild, { showEconomy, activeTab });

  const { data: allTopics = [] } = useTopics();
  const { data: allTerritories = [] } = useTerritories();

  // ── Identity state ──
  const [name, setName] = useState(guild.name);
  const [logoUrl, setLogoUrl] = useState(guild.logo_url ?? "");
  const [bannerUrl, setBannerUrl] = useState(guild.banner_url ?? "");
  const [description, setDescription] = useState(guild.description ?? "");
  const [type, setType] = useState<GuildType>(guild.type as GuildType);

  const currentTopicIds = (guild.guild_topics || []).map((gt: any) => gt.topic_id);
  const currentTerritoryIds = (guild.guild_territories || []).map((gt: any) => gt.territory_id);
  const [selectedTopics, setSelectedTopics] = useState<string[]>(currentTopicIds);
  const [selectedTerritories, setSelectedTerritories] = useState<string[]>(currentTerritoryIds);
  const [universeVisibility, setUniverseVisibility] = useState<string>(guild.universe_visibility ?? "both");

  // Social links state
  const [guildWebsiteUrl, setGuildWebsiteUrl] = useState(guild.website_url ?? "");
  const [guildTwitterUrl, setGuildTwitterUrl] = useState(guild.twitter_url ?? "");
  const [guildLinkedinUrl, setGuildLinkedinUrl] = useState(guild.linkedin_url ?? "");
  const [guildInstagramUrl, setGuildInstagramUrl] = useState(guild.instagram_url ?? "");

  // ── Members ──
  const { data: members = [], refetch: refetchMembers } = useQuery({
    queryKey: ["guild-members-settings", guildId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("guild_members")
        .select("id, user_id, role, joined_at")
        .eq("guild_id", guildId);
      if (error) throw error;
      // fetch profiles for members
      const userIds = data.map((m: any) => m.user_id);
      const { data: profilesRaw } = await supabase
        .from("profiles")
        .select("user_id, name, avatar_url")
        .in("user_id", userIds);
      const profiles = await attachEmails(profilesRaw);
      return data.map((m: any) => ({
        ...m,
        user: profiles?.find((p: any) => p.user_id === m.user_id),
      }));
    },
  });

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");

  // ── Services ──
  const { data: guildServices = [], refetch: refetchServices } = useQuery({
    queryKey: ["guild-services-settings", guildId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("services")
        .select("*")
        .eq("provider_guild_id", guildId)
        .eq("is_deleted", false);
      if (error) throw error;
      return data;
    },
  });

  const [createSvcOpen, setCreateSvcOpen] = useState(false);
  const [svcTitle, setSvcTitle] = useState("");
  const [svcDesc, setSvcDesc] = useState("");
  const [svcDuration, setSvcDuration] = useState("60");
  const [svcPrice, setSvcPrice] = useState("0");
  const [svcLocationType, setSvcLocationType] = useState<OnlineLocationType>(OnlineLocationType.JITSI);
  const [svcImageUrl, setSvcImageUrl] = useState<string | undefined>();

  // ── Membership policy state ──
  const [joinPolicy, setJoinPolicy] = useState<GuildJoinPolicy>(
    (guild.join_policy as GuildJoinPolicy) || GuildJoinPolicy.OPEN
  );
  const [appQuestions, setAppQuestions] = useState<string[]>(
    (guild.application_questions as string[]) || []
  );

  // ── Defaults state ──
  const [podAccessPolicy, setPodAccessPolicy] = useState<"OPEN" | "GUILD_MEMBERS" | "INVITE_ONLY">("OPEN");
  const [defaultQuestTopics, setDefaultQuestTopics] = useState<string[]>([]);
  const [defaultQuestTerritories, setDefaultQuestTerritories] = useState<string[]>([]);
  const [ocuDefaultEnabled, setOcuDefaultEnabled] = useState<boolean>((guild as any).ocu_default_enabled ?? false);

  // ── Features config state ──
  const defaultFeatures = { kanbanBoard: true, docsSpace: true, events: true, applicationProcess: true, subtasks: true, discussionTab: true, discussionAccess: "members", discussionPostPermission: "MEMBER", showMemberServices: true, rituals: true };
  const parsedFeatures = typeof guild.features_config === "object" && guild.features_config ? { ...defaultFeatures, ...guild.features_config } : defaultFeatures;
  const [featuresConfig, setFeaturesConfig] = useState(parsedFeatures);

  const toggleFeature = (key: string) => setFeaturesConfig((prev: any) => ({ ...prev, [key]: !prev[key] }));

  const handleSaveFeatures = async () => {
    const { error } = await supabase.from("guilds").update({ features_config: featuresConfig as any }).eq("id", guildId);
    if (error) { toast({ title: t("uiGuildSettings.failedToSaveFeatures"), variant: "destructive" }); return; }
    qc.invalidateQueries({ queryKey: ["guild-settings", guildId] });
    qc.invalidateQueries({ queryKey: ["guild", guildId] });
    toast({ title: t("uiGuildSettings.featuresSaved") });
  };

  // ── Handlers ──
  const toggleTopic = (topicId: string) =>
    setSelectedTopics((prev) => prev.includes(topicId) ? prev.filter((id) => id !== topicId) : [...prev, topicId]);
  const toggleTerritory = (territoryId: string) =>
    setSelectedTerritories((prev) => prev.includes(territoryId) ? prev.filter((id) => id !== territoryId) : [...prev, territoryId]);
  const toggleDefaultQuestTopic = (id: string) =>
    setDefaultQuestTopics((p) => p.includes(id) ? p.filter((x) => x !== id) : [...p, id]);
  const toggleDefaultQuestTerritory = (id: string) =>
    setDefaultQuestTerritories((p) => p.includes(id) ? p.filter((x) => x !== id) : [...p, id]);

  const handleSaveIdentity = async () => {
    const { error } = await supabase
      .from("guilds")
      .update({
        name: name.trim() || guild.name,
        logo_url: logoUrl.trim() || null,
        banner_url: bannerUrl.trim() || null,
        description: description.trim() || null,
        type: type as any,
        universe_visibility: universeVisibility,
        website_url: normalizeUrl(guildWebsiteUrl) ?? null,
        twitter_url: normalizeUrl(guildTwitterUrl) ?? null,
        linkedin_url: normalizeUrl(guildLinkedinUrl) ?? null,
        instagram_url: normalizeUrl(guildInstagramUrl) ?? null,
      } as any)
      .eq("id", guildId);
    if (error) { toast({ title: t("uiGuildSettings.failedToSave"), variant: "destructive" }); return; }

    // Sync topics
    await supabase.from("guild_topics").delete().eq("guild_id", guildId);
    if (selectedTopics.length > 0) {
      await supabase.from("guild_topics").insert(
        selectedTopics.map((topicId) => ({ guild_id: guildId, topic_id: topicId }))
      );
    }
    // Territoires : seulement les ajouts et les retraits, pour garder le territoire principal et le type de lien des autres
    const { data: savedTerritories, error: territoriesError } = await supabase.from("guild_territories").select("territory_id").eq("guild_id", guildId);
    if (territoriesError) { toast({ title: t("uiGuildSettings.failedToSave"), variant: "destructive" }); return; }
    const territories = territoryChanges(savedTerritories.map((row) => row.territory_id), selectedTerritories);
    if (territories.removed.length > 0) {
      await supabase.from("guild_territories").delete().eq("guild_id", guildId).in("territory_id", territories.removed);
    }
    if (territories.added.length > 0) {
      await supabase.from("guild_territories").insert(territories.added.map((territoryId) => ({ guild_id: guildId, territory_id: territoryId })));
    }

    // Drop stale auto-translations of name/description so the new text shows in every language
    const nameChanged = (name.trim() || guild.name) !== guild.name;
    const descChanged = (description.trim() || null) !== (guild.description ?? null);
    const staleFields = [nameChanged && "name", descChanged && "description"].filter(Boolean) as string[];
    if (staleFields.length > 0) {
      await supabase
        .from("content_translations")
        .delete()
        .eq("entity_type", "GUILD")
        .eq("entity_id", guildId)
        .in("field_name", staleFields);
    }

    qc.invalidateQueries({ queryKey: ["guild-settings", guildId] });
    qc.invalidateQueries({ queryKey: ["guild", guildId] });
    qc.invalidateQueries({ queryKey: ["guilds"] });
    qc.invalidateQueries({ queryKey: ["my-guilds"] });
    qc.invalidateQueries({ queryKey: ["content-translations-batch", "GUILD", guildId] });
    qc.invalidateQueries({ queryKey: ["content-translation-all", "GUILD", guildId] });
    // Notify followers only about profile update (skip if private)
    if (guild.universe_visibility !== "private") {
      notifyEntityFollowersAndMembers({
        entityType: "GUILD", entityId: guildId, entityName: name.trim() || guild.name,
        actorUserId: currentUser.id, notifType: "FOLLOWED_ENTITY_UPDATE",
        title: `${name.trim() || guild.name} updated their profile`,
        body: "The guild you follow has new information",
        deepLinkUrl: `/guilds/${guildId}`,
        followersOnly: true,
      });
    }
    toast({ title: t("uiGuildSettings.guildIdentityUpdated") });
  };

  const inviteMember = async (selectedUserId: string) => {
    if (!selectedUserId) return;
    const already = members.some((m: any) => m.user_id === selectedUserId);
    if (already) { toast({ title: t("uiGuildSettings.alreadyAMember"), variant: "destructive" }); return; }
    const { error } = await supabase.from("guild_members").insert({
      guild_id: guildId, user_id: selectedUserId, role: "MEMBER" as any,
    });
    if (error) { toast({ title: t("uiGuildSettings.failedToAddMember"), variant: "destructive" }); return; }
    sendInviteNotification({ invitedUserId: selectedUserId, inviterName: currentUser.name, entityType: "guild", entityId: guildId!, entityName: guild?.name || "Guild" });
    notifyGuildMemberAdded({ guildId: guildId!, userId: selectedUserId });
    setInviteOpen(false);
    refetchMembers();
    // Notify followers about new member (skip if private)
    if (guild.universe_visibility !== "private") {
      notifyEntityFollowersAndMembers({
        entityType: "GUILD", entityId: guildId, entityName: guild.name,
        actorUserId: currentUser.id, notifType: "FOLLOWED_ENTITY_NEW_MEMBER",
        title: t("uiGuildSettings.newMemberJoinedAGuildYou"),
        body: `${guild.name} has a new member`,
        deepLinkUrl: `/guilds/${guildId}`,
        followersOnly: true,
      });
    }
    toast({ title: t("uiGuildSettings.memberAdded") });
  };

  const toggleMemberRole = async (memberId: string) => {
    const gm = members.find((m: any) => m.id === memberId);
    if (!gm) return;
    const admins = members.filter((m: any) => m.role === "ADMIN");
    if (gm.role === "ADMIN" && admins.length <= 1) {
      toast({ title: t("uiGuildSettings.cannotDemote"), description: t("uiGuildSettings.atLeastOneAdminMustExist"), variant: "destructive" });
      return;
    }
    const newRole = gm.role === "ADMIN" ? "MEMBER" : "ADMIN";
    const { error } = await supabase.from("guild_members").update({ role: newRole as any }).eq("id", memberId);
    if (error) { toast({ title: t("uiGuildSettings.failedToUpdateRole"), description: error.message, variant: "destructive" }); return; }
    notifyGuildRoleChanged({ guildId: guildId!, userId: gm.user_id, newRole });
    refetchMembers();
    toast({ title: `Role changed to ${newRole.toLowerCase()}` });
  };

  const removeMember = async (memberId: string) => {
    const gm = members.find((m: any) => m.id === memberId);
    if (!gm || gm.user_id === currentUser.id) return;
    if (gm.role === "ADMIN") {
      const admins = members.filter((m: any) => m.role === "ADMIN");
      if (admins.length <= 1) { toast({ title: t("uiGuildSettings.cannotRemoveTheLastAdmin"), variant: "destructive" }); return; }
    }
    await supabase.from("guild_members").delete().eq("id", memberId);
    refetchMembers();
    toast({ title: t("uiGuildSettings.memberRemoved") });
  };

  const createGuildService = async () => {
    if (!svcTitle.trim()) return;
    const { error } = await supabase.from("services").insert({
      title: svcTitle.trim(),
      description: svcDesc.trim() || null,
      provider_guild_id: guildId,
      owner_type: "GUILD",
      owner_id: guildId,
      duration_minutes: Number(svcDuration) || 60,
      price_amount: Number(svcPrice) || 0,
      price_currency: "EUR",
      online_location_type: svcLocationType,
      is_active: true,
      image_url: svcImageUrl || null,
    } as any);
    if (error) { toast({ title: t("uiGuildSettings.failedToCreateService"), variant: "destructive" }); return; }
    notifyEntityFollowersAndMembers({
      entityType: "GUILD", entityId: guildId, entityName: guild.name,
      actorUserId: currentUser.id, notifType: "FOLLOWED_ENTITY_NEW_SERVICE",
      title: `New service: ${svcTitle.trim()}`, body: `A new service was added in ${guild.name}`,
      deepLinkUrl: `/guilds/${guildId}?tab=services`,
    });
    setSvcTitle(""); setSvcDesc(""); setSvcDuration("60"); setSvcPrice("0");
    setSvcLocationType(OnlineLocationType.JITSI); setSvcImageUrl(undefined);
    setCreateSvcOpen(false);
    refetchServices();
    toast({ title: t("uiGuildSettings.guildServiceCreated") });
  };

  const toggleServiceActive = async (svc: any) => {
    await supabase.from("services").update({ is_active: !svc.is_active }).eq("id", svc.id);
    refetchServices();
    toast({ title: svc.is_active ? t("uiGuildSettings.servicePaused") : t("uiGuildSettings.serviceResumed") });
  };

  return (
    <PageShell><FrenchTextOverlay>
      <Button variant="ghost" size="sm" asChild className="mb-4">
        <Link to={`/guilds/${guildId}`}><ArrowLeft className="h-4 w-4 mr-1" /> {t("uiGuildSettings.backToGuild")}</Link>
      </Button>

      <div className="max-w-5xl mx-auto">
        <div className="flex items-center gap-3 mb-6">
          {guild.logo_url && <img src={guild.logo_url} className="h-10 w-10 rounded-lg" alt="" />}
          <div>
            <h1 className="font-display text-2xl font-bold">{t("uiGuildSettings.guildSettings")}</h1>
            <p className="text-sm text-muted-foreground">{guild.name}</p>
          </div>
          {guild.is_approved ? (
            <Badge className="bg-primary/10 text-primary border-0 ml-auto"><ShieldCheck className="h-3 w-3 mr-1" /> {t("uiGuildSettings.approved")}</Badge>
          ) : (
            <Badge variant="outline" className="ml-auto"><AlertCircle className="h-3 w-3 mr-1" /> {t("uiGuildSettings.awaitingModeration")}</Badge>
          )}
        </div>

        <div className="flex flex-col md:flex-row gap-6">
          {/* Sidebar */}
          <nav className="md:w-52 shrink-0 space-y-1">
            {sections.map((section) => (
              <div key={section.key} className="pb-3">
                <h2 className="px-3 pb-1 text-xs font-semibold text-muted-foreground">{t(`guildSettings.sections.${section.key}`)}</h2>
                {section.tabs.map((key) => TABS.find((tab) => tab.key === key)!).map((tab) => (
                  <button
                    key={tab.key}
                    onClick={() => setActiveTab(tab.key)}
                    aria-current={activeTab === tab.key ? "page" : undefined}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors text-left ${
                      activeTab === tab.key
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground"
                    }`}
                  >
                    <tab.icon className="h-4 w-4 shrink-0" />
                    {tab.label}
                  </button>
                ))}
              </div>
            ))}
            {hidesInternalEconomy(guild) && !sections.some((section) => section.key === "economy") && (
              <div className="px-3 space-y-1">
                <p className="text-xs text-muted-foreground">{t("guildSettings.economyHidden")}</p>
                <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => setShowEconomy(true)}>{t("guildSettings.showEconomy")}</Button>
              </div>
            )}
          </nav>

          {/* Content */}
          <div className="flex-1 min-w-0">
            <motion.div key={activeTab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>

              {/* ── Identity & Profile ── */}
              {activeTab === "identity" && (
                <div className="space-y-5 max-w-lg">
                  <Section title={t("uiGuildSettings.guildIdentity")} icon={<Shield className="h-5 w-5" />}>
                    <div className="space-y-4">
                      <div><label className="text-sm font-medium mb-1 block">{t("uiGuildSettings.name")}</label><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></div>
                      <ImageUpload label={t("uiGuildSettings.logo")} currentImageUrl={logoUrl || undefined} onChange={(url) => setLogoUrl(url ?? "")} aspectRatio="1/1" description={t("uiGuildSettings.squareLogoRecommended256256")} />
                      <ImageUpload label={t("uiGuildSettings.bannerOptional")} currentImageUrl={bannerUrl || undefined} onChange={(url) => setBannerUrl(url ?? "")} aspectRatio="16/9" description={t("uiGuildSettings.wideBannerRecommended1200400")} />
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-sm font-medium">{t("uiGuildSettings.description")}</label>
                          <AIWriterButton
                            type="guild_identity"
                            context={{ title: name, guildType: type, memberCount: guild.guild_members?.length || 0 }}
                            currentText={description}
                            onAccept={(text) => setDescription(text)}
                          />
                        </div>
                        <Textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} className="resize-none min-h-[120px]" />
                      </div>
                      <div><label className="text-sm font-medium mb-1 block">{t("uiGuildSettings.type")}</label>
                        <Select value={type} onValueChange={(v) => setType(v as GuildType)}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value={GuildType.GUILD}>{t("uiGuildSettings.guild")}</SelectItem>
                            <SelectItem value={GuildType.NETWORK}>{t("uiGuildSettings.network")}</SelectItem>
                            <SelectItem value={GuildType.COLLECTIVE}>{t("uiGuildSettings.collective")}</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </Section>

                  <Separator />

                  <Section title={t("uiGuildSettings.topicsHouses")} icon={<Hash className="h-5 w-5" />}>
                    <SearchableTagPicker
                      label={t("uiGuildSettings.topics")}
                      items={allTopics.map((t: any) => ({ id: t.id, name: t.name }))}
                      selectedIds={selectedTopics}
                      onToggle={toggleTopic}
                      onSelectAll={() => setSelectedTopics(allTopics.map((t: any) => t.id))}
                      onClearAll={() => setSelectedTopics([])}
                      variant="checkboxes"
                    />
                  </Section>

                  <Section title={t("uiGuildSettings.territories")} icon={<MapPin className="h-5 w-5" />}>
                    <SearchableTagPicker
                      label={t("uiGuildSettings.territories")}
                      items={allTerritories.map((t: any) => ({ id: t.id, name: t.name, subtitle: t.level?.toLowerCase() }))}
                      selectedIds={selectedTerritories}
                      onToggle={toggleTerritory}
                      onSelectAll={() => setSelectedTerritories(allTerritories.map((t: any) => t.id))}
                      onClearAll={() => setSelectedTerritories([])}
                      variant="checkboxes"
                    />
                  </Section>

                  <Section title={t("uiGuildSettings.universeVisibility")} icon={<Settings className="h-5 w-5" />}>
                    <p className="text-xs text-muted-foreground mb-2">
                      {t("uiGuildSettings.controlInWhichUniverseThisGuild")}
                    </p>
                    <Select value={universeVisibility} onValueChange={setUniverseVisibility}>
                      <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="both">{t("uiGuildSettings.bothUniverses")}</SelectItem>
                        <SelectItem value="creative">{t("uiGuildSettings.creativeUniverseOnly")}</SelectItem>
                        <SelectItem value="impact">{t("uiGuildSettings.impactUniverseOnly")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </Section>

                  <Button onClick={handleSaveIdentity} className="w-full"><Save className="h-4 w-4 mr-2" /> {t("uiGuildSettings.saveIdentity")}</Button>

                  <Separator />

                  <Section title={t("uiGuildSettings.linksSocial")} icon={<Shield className="h-5 w-5" />}>
                    <SocialLinksEdit
                      data={{ websiteUrl: guildWebsiteUrl, twitterUrl: guildTwitterUrl, linkedinUrl: guildLinkedinUrl, instagramUrl: guildInstagramUrl }}
                      onChange={(key, value) => {
                        if (key === "websiteUrl") setGuildWebsiteUrl(value);
                        else if (key === "twitterUrl") setGuildTwitterUrl(value);
                        else if (key === "linkedinUrl") setGuildLinkedinUrl(value);
                        else if (key === "instagramUrl") setGuildInstagramUrl(value);
                      }}
                    />
                    <p className="text-xs text-muted-foreground mt-2">{t("uiGuildSettings.linksAreSavedWhenYouClick")}</p>
                  </Section>

                  <PhysicalPlaceSection
                    guildId={guildId}
                    initial={!!(guild as any).is_physical_place}
                    onSaved={() => qc.invalidateQueries({ queryKey: ["guild-settings", guildId] })}
                  />
                </div>
              )}

              {/* ── Features ── */}
              {activeTab === "features" && (
                <div className="space-y-5 max-w-lg">
                  <Section title={t("uiGuildSettings.collaborationFeatures")} icon={<Puzzle className="h-5 w-5" />}>
                    <p className="text-sm text-muted-foreground mb-4">{t("uiGuildSettings.enableOrDisableToolsForThis")}</p>
                    <div className="space-y-4">
                      {[
                        { key: "kanbanBoard", label: t("uiGuildSettings.kanbanBoard"), desc: t("uiGuildSettings.visualBoardToTrackQuestStatus"), icon: LayoutGrid },
                        { key: "subtasks", label: t("uiGuildSettings.subtasks"), desc: t("uiGuildSettings.breakQuestsIntoSmallerTasksWith"), icon: ListChecks },
                        { key: "docsSpace", label: t("uiGuildSettings.docsSpace"), desc: t("uiGuildSettings.notionLikeDocumentsForGuildKnowledge"), icon: FileText },
                        { key: "events", label: t("uiGuildSettings.events"), desc: t("uiGuildSettings.createOnlineOfflineEventsWithAttendees"), icon: CalendarDays },
                        { key: "applicationProcess", label: t("uiGuildSettings.applicationProcess"), desc: t("uiGuildSettings.requireApplicationsForNewMembers"), icon: ClipboardList },
                        { key: "showMemberServices", label: t("uiGuildSettings.memberServices"), desc: t("uiGuildSettings.displayServicesOfferedByGuildMembers"), icon: Briefcase },
                        { key: "rituals", label: t("uiGuildSettings.rituals"), desc: t("uiGuildSettings.recurringSessionsWithVideoCallsNotes"), icon: CalendarDays },
                      ].map(({ key, label, desc, icon: Icon }) => (
                        <div key={key} className="flex items-center justify-between rounded-lg border border-border bg-card p-4">
                          <div className="flex items-center gap-3">
                            <Icon className="h-5 w-5 text-muted-foreground" />
                            <div>
                              <Label className="text-sm font-medium">{label}</Label>
                              <p className="text-xs text-muted-foreground">{desc}</p>
                            </div>
                          </div>
                          <Switch checked={(featuresConfig as any)[key]} onCheckedChange={() => toggleFeature(key)} />
                        </div>
                      ))}
                    </div>
                    <Button onClick={handleSaveFeatures} className="w-full mt-4"><Save className="h-4 w-4 mr-2" /> {t("uiGuildSettings.saveFeatures")}</Button>
                  </Section>

                  {/* Discussion settings */}
                  <Section title={t("uiGuildSettings.discussionTab")} icon={<CalendarDays className="h-5 w-5" />}>
                    <p className="text-sm text-muted-foreground mb-4">
                      {t("uiGuildSettings.configureTheGuildSDiscussionBoard")}
                    </p>
                    <div className="space-y-4">
                      <div className="flex items-center justify-between rounded-lg border border-border bg-card p-4">
                        <div className="flex items-center gap-3">
                          <CalendarDays className="h-5 w-5 text-muted-foreground" />
                          <div>
                            <Label className="text-sm font-medium">{t("uiGuildSettings.enableDiscussionTab")}</Label>
                            <p className="text-xs text-muted-foreground">{t("uiGuildSettings.showADedicatedDiscussionFeedOn")}</p>
                          </div>
                        </div>
                        <Switch checked={(featuresConfig as any).discussionTab} onCheckedChange={() => toggleFeature("discussionTab")} />
                      </div>

                      {(featuresConfig as any).discussionTab && (
                        <>
                          <div>
                            <Label className="text-sm font-medium mb-1 block">{t("uiGuildSettings.whoCanAccessTheDiscussionTab")}</Label>
                            <p className="text-xs text-muted-foreground mb-2">
                              {t("uiGuildSettings.controlWhetherTheTabIsVisible")}
                            </p>
                            <Select
                              value={(featuresConfig as any).discussionAccess || "members"}
                              onValueChange={(v) => setFeaturesConfig((prev: any) => ({ ...prev, discussionAccess: v }))}
                            >
                              <SelectTrigger><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="members">{t("uiGuildSettings.membersOnlyValidated")}</SelectItem>
                                <SelectItem value="public">{t("uiGuildSettings.publicAnyoneCanView")}</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div>
                            <Label className="text-sm font-medium mb-1 block">{t("uiGuildSettings.whoCanCreatePosts")}</Label>
                            <p className="text-xs text-muted-foreground mb-2">
                              {t("uiGuildSettings.chooseWhetherAllMembersOrOnly")}
                            </p>
                            <Select
                              value={(featuresConfig as any).discussionPostPermission || "MEMBER"}
                              onValueChange={(v) => setFeaturesConfig((prev: any) => ({ ...prev, discussionPostPermission: v }))}
                            >
                              <SelectTrigger><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="ADMIN">{t("uiGuildSettings.adminsOnly")}</SelectItem>
                                <SelectItem value="MEMBER">{t("uiGuildSettings.allMembers")}</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </>
                      )}
                    </div>
                    <Button onClick={handleSaveFeatures} className="w-full mt-4"><Save className="h-4 w-4 mr-2" /> {t("uiGuildSettings.saveDiscussionSettings")}</Button>
                  </Section>

                  <GuildFeatureSuggestionBox guildId={guildId} userId={currentUser.id} />
                </div>
              )}

              {/* ── Governance ── */}
              {activeTab === "governance" && (
                <div className="space-y-5 max-w-lg">
                  <Section title={t("uiGuildSettings.governanceDecisions")} icon={<Vote className="h-5 w-5" />}>
                    <p className="text-sm text-muted-foreground mb-4">
                      {t("uiGuildSettings.controlHowDecisionsAndProposalsWork")}
                    </p>
                    <div className="space-y-4">
                      <div>
                        <Label className="text-sm font-medium mb-1 block">{t("uiGuildSettings.whoCanProposeDecisions")}</Label>
                        <p className="text-xs text-muted-foreground mb-2">
                          {t("uiGuildSettings.chooseWhichMembersAreAllowedTo")}
                        </p>
                        <Select
                          value={(featuresConfig as any).decisionProposerRole || "ADMIN"}
                          onValueChange={(v) => setFeaturesConfig((prev: any) => ({ ...prev, decisionProposerRole: v }))}
                        >
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="ADMIN">{t("uiGuildSettings.adminsOnly")}</SelectItem>
                            <SelectItem value="MEMBER">{t("uiGuildSettings.allMembers")}</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    <Button onClick={handleSaveFeatures} className="w-full mt-4">
                      <Save className="h-4 w-4 mr-2" /> {t("uiGuildSettings.saveGovernanceSettings")}
                    </Button>
                  </Section>

                  <Separator />

                  <Section title={t("guildSettings.votes")} icon={<Vote className="h-5 w-5" />}>
                    <div className="space-y-4">
                      <div>
                        <div className="flex items-center gap-1.5 mb-1">
                          <Label className="text-sm font-medium">{t("uiGuildSettings.governanceModel")}</Label>
                          <span
                            className="text-muted-foreground cursor-help"
                            title={t("uiGuildSettings.thisGovernsHowContributionTranslatesTo")}
                          >
                            <AlertCircle className="h-3.5 w-3.5" />
                          </span>
                        </div>
                        <Select
                          defaultValue={(guild as any).governance_model ?? "1h1v"}
                          onValueChange={async (v) => {
                            await supabase.from("guilds").update({ governance_model: v } as any).eq("id", guildId);
                            qc.invalidateQueries({ queryKey: ["guild-settings", guildId] });
                            toast({ title: t("uiGuildSettings.governanceModelUpdated") });
                          }}
                        >
                          <SelectTrigger className="max-w-xs"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="1h1v">{t("uiGuildSettings.1Human1Vote")}</SelectItem>
                            <SelectItem value="soft_log">{t("uiGuildSettings.softLogarithmic")}</SelectItem>
                            <SelectItem value="strong_log">{t("uiGuildSettings.strongLogarithmic")}</SelectItem>
                            <SelectItem value="pure_pct">{t("uiGuildSettings.purePercentage")}</SelectItem>
                          </SelectContent>
                        </Select>
                        <p className="text-xs text-muted-foreground mt-1">
                          {t("uiGuildSettings.controlsHowContributionShareTranslatesTo")}
                        </p>
                      </div>

                      {/* Amendment threshold toggle for pure_pct */}
                      {((guild as any).governance_model === "pure_pct") && (
                        <div className="rounded-md border border-border bg-muted/30 p-3 space-y-2">
                          <div className="flex items-center justify-between">
                            <div>
                              <Label className="text-sm font-medium">{t("uiGuildSettings.weightedAmendmentThreshold")}</Label>
                              <p className="text-xs text-muted-foreground">
                                {t("uiGuildSettings.use50OfWeightedVoteInstead")}
                              </p>
                            </div>
                            <Switch
                              defaultChecked={false}
                              onCheckedChange={async (checked) => {
                                toast({ title: checked ? t("uiGuildSettings.weightedThresholdEnabled") : t("uiGuildSettings.unanimousConsensusRestored"), description: t("uiGuildSettings.applyThisPerQuestInQuest") });
                              }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </Section>

                  <Separator />

                  <SourceRoleTransfer
                    entityType="guild"
                    entityId={guildId}
                    members={members}
                    currentUserId={currentUser.id}
                  />
                </div>
              )}

              {/* ── Contribution accounting (économie interne) ── */}
              {activeTab === "accounting" && (
                <div className="space-y-5 max-w-lg">
                  <Section title={t("uiGuildSettings.contributionAccounting")} icon={<Coins className="h-5 w-5" />}>
                    <div className="space-y-4">
                      <div>
                        <div className="flex items-center gap-1.5 mb-1">
                          <Label className="text-sm font-medium">{t("uiGuildSettings.fmvRatePerHalfDay")}</Label>
                          <span
                            className="text-muted-foreground cursor-help"
                            title={t("uiGuildSettings.fairMarketValueRateUsedTo")}
                          >
                            <AlertCircle className="h-3.5 w-3.5" />
                          </span>
                        </div>
                        <Input
                          type="number"
                          min={10}
                          max={5000}
                          defaultValue={(guild as any).fmv_rate_per_half_day ?? 200}
                          onChange={async (e) => {
                            const val = Math.max(10, Math.min(5000, Number(e.target.value) || 200));
                            await supabase.from("guilds").update({ fmv_rate_per_half_day: val } as any).eq("id", guildId);
                            qc.invalidateQueries({ queryKey: ["guild-settings", guildId] });
                          }}
                          className="max-w-[200px]"
                        />
                        <p className="text-xs text-muted-foreground mt-1">{t("uiGuildSettings.default200Range105000")}</p>
                      </div>

                      {/* ── Contribution type settings ── */}
                      <div className="space-y-4 border-t border-border/40 pt-4 mt-4">
                        <p className="text-sm font-semibold">{t("uiGuildSettings.contributionTypeSettings")}</p>

                        {/* Cash multiplier */}
                        <div>
                          <Label className="text-sm font-medium">
                            {t("uiGuildSettings.cashEquivalentMultiplier")}
                            <span className="text-xs text-muted-foreground font-normal ml-2">
                              {t("uiGuildSettings.appliesToExpensesSuppliesEquipmentFacilities")}
                            </span>
                          </Label>
                          <div className="flex items-center gap-2 mt-1">
                            <Input
                              type="number"
                              min={1}
                              max={5}
                              step={0.25}
                              defaultValue={(guild as any).cash_multiplier ?? 2}
                              className="w-24"
                              onChange={async (e) => {
                                const val = Math.max(1, Math.min(5, Number(e.target.value) || 2));
                                await supabase.from("guilds").update({ cash_multiplier: val } as any).eq("id", guildId);
                                qc.invalidateQueries({ queryKey: ["guild-settings", guildId] });
                              }}
                            />
                            <span className="text-sm text-muted-foreground">× FMV</span>
                            {((guild as any).cash_multiplier ?? 2) !== 2 && (
                              <Badge variant="secondary" className="text-[10px]">
                                {t("uiGuildSettings.slicingPieDefaultIs2")}
                              </Badge>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground mt-1">
                            {t("uiGuildSettings.cashContributionsCarryHigherRiskThan")}
                          </p>
                        </div>

                        {/* Default commission % */}
                        <div>
                          <Label className="text-sm font-medium">
                            {t("uiGuildSettings.defaultCommissionForSalesFinderS")}
                          </Label>
                          <div className="flex items-center gap-2 mt-1">
                            <Input
                              type="number"
                              min={0}
                              max={100}
                              step={0.5}
                              defaultValue={(guild as any).sales_commission_default_pct ?? 10}
                              className="w-24"
                              onChange={async (e) => {
                                const val = Math.max(0, Math.min(100, Number(e.target.value) || 10));
                                await supabase.from("guilds").update({ sales_commission_default_pct: val } as any).eq("id", guildId);
                                qc.invalidateQueries({ queryKey: ["guild-settings", guildId] });
                              }}
                            />
                            <span className="text-sm text-muted-foreground">%</span>
                          </div>
                          <p className="text-xs text-muted-foreground mt-1">
                            {t("uiGuildSettings.contributorsCanOverrideThisPerEntry")}
                          </p>
                        </div>

                        {/* Evidence requirement */}
                        <div>
                          <Label className="text-sm font-medium">{t("uiGuildSettings.evidenceRequirement")}</Label>
                          <Select
                            defaultValue={
                              (guild as any).evidence_required_override === true ? "all" :
                              (guild as any).evidence_required_override === false ? "none" : "default"
                            }
                            onValueChange={async (v) => {
                              const override = v === "all" ? true : v === "none" ? false : null;
                              await supabase.from("guilds").update({ evidence_required_override: override } as any).eq("id", guildId);
                              qc.invalidateQueries({ queryKey: ["guild-settings", guildId] });
                              toast({ title: t("uiGuildSettings.evidencePolicyUpdated") });
                            }}
                          >
                            <SelectTrigger className="w-full mt-1"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="default">
                                {t("uiGuildSettings.defaultRequiredForExpensesSuppliesEquipment")}
                              </SelectItem>
                              <SelectItem value="all">
                                {t("uiGuildSettings.strictRequiredForAllContributionTypes")}
                              </SelectItem>
                              <SelectItem value="none">
                                {t("uiGuildSettings.relaxedNeverRequiredTrustBasedCooperative")}
                              </SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                    </div>
                  </Section>

                  <Separator />

                  <ExitProtocolSettings guild={guild} guildId={guildId} />
                </div>
              )}

              {/* ── Membership Policy ── */}
              {activeTab === "membership" && (
                <MembershipPolicyEditor
                  joinPolicy={guild.join_policy || "OPEN"}
                  applicationQuestions={(guild.application_questions as string[]) || []}
                  onSave={async (policy, questions) => {
                    await supabase.from("guilds").update({
                      join_policy: policy as any,
                      application_questions: questions as any,
                    }).eq("id", guildId);
                    qc.invalidateQueries({ queryKey: ["guild-settings", guildId] });
                    toast({ title: t("uiGuildSettings.membershipPolicySaved") });
                  }}
                />
              )}

              {/* ── Membership & Contributions ── */}
              {activeTab === "membership-contributions" && (
                // La cotisation qui s'applique vient en premier.
                guild.euro_membership_enabled ? (
                  <div className="space-y-8">
                    <GuildEuroPlansSettings guild={guild} guildId={guildId} />
                    <GuildJoinPageSettings guild={guild} guildId={guildId} />
                    <GuildSolidarityCodes guildId={guildId} />
                    <GuildTransferOrders guildId={guildId} />
                    <GuildMembershipSettingsPanel guild={guild} guildId={guildId} />
                  </div>
                ) : (
                  <>
                    <GuildMembershipSettingsPanel guild={guild} guildId={guildId} />
                    <GuildEuroPlansSettings guild={guild} guildId={guildId} />
                  </>
                )
              )}

              {activeTab === "adherents" && <GuildMembershipAdmin guildId={guildId} userId={currentUser.id}/>}

              {/* ── Applications ── */}
              {activeTab === "applications" && (
                <EntityApplicationsTab entityType="guild" entityId={guildId} currentUserId={currentUser.id} />
              )}

              {/* ── Membership & Roles ── */}
              {activeTab === "members" && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <Section title={`Members (${members.length})`} icon={<Users className="h-5 w-5" />}><span /></Section>
                    <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
                      <DialogTrigger asChild><Button size="sm"><UserPlus className="h-4 w-4 mr-1" /> {t("uiGuildSettings.addMember")}</Button></DialogTrigger>
                      <DialogContent className="sm:max-w-xl overflow-visible">
                        <DialogHeader><DialogTitle>{t("uiGuildSettings.addMember2")}</DialogTitle></DialogHeader>
                        <div className="space-y-4 mt-2">
                          <div>
                            <label className="text-sm font-medium mb-1 block">{t("uiGuildSettings.searchByName")}</label>
                            <UserSearchInput
                              onSelect={(user) => inviteMember(user.user_id)}
                              placeholder={t("uiGuildSettings.typeAMemberName")}
                              excludeUserIds={members.map((m: any) => m.user_id)}
                            />
                          </div>
                        </div>
                      </DialogContent>
                    </Dialog>
                  </div>

                  <div className="rounded-lg border border-border overflow-hidden">
                    <table className="block w-full text-sm xl:table xl:table-fixed">
                      <thead className="hidden bg-muted/50 xl:table-header-group">
                        <tr>
                          <th className="w-[42%] text-left px-4 py-2 font-medium">{t("uiGuildSettings.user")}</th>
                          <th className="text-left px-4 py-2 font-medium">{t("uiGuildSettings.role")}</th>
                          <th className="w-24 text-right px-4 py-2 font-medium">{t("uiGuildSettings.actions")}</th>
                        </tr>
                      </thead>
                      <tbody className="block xl:table-row-group">
                        {members.map((m: any) => (
                          <tr key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 gap-y-2 border-t border-border p-3 first:border-t-0 xl:table-row xl:p-0 xl:first:border-t">
                            <td className="block min-w-0 xl:table-cell xl:px-4 xl:py-3 xl:align-top">
                              <div className="flex items-start gap-2">
                                <Avatar className="h-8 w-8 shrink-0"><AvatarImage src={m.user?.avatar_url} /><AvatarFallback>{m.user?.name?.[0]}</AvatarFallback></Avatar>
                                <div className="min-w-0">
                                  <p className="break-words font-medium">{m.user?.name}</p>
                                  <p className="break-all text-xs text-muted-foreground">{m.user?.email}</p>
                                  <p className="mt-1 text-xs text-muted-foreground">
                                    {formatDistanceToNow(new Date(m.joined_at), { addSuffix: true })}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="order-3 col-span-2 block min-w-0 xl:table-cell xl:px-4 xl:py-3 xl:align-top">
                              <div className="flex flex-wrap items-start gap-1.5">
                                <Badge variant={m.role === "ADMIN" ? "default" : "outline"} className="max-w-full whitespace-normal capitalize text-xs">
                                  {m.role === "ADMIN" && <Crown className="h-3 w-3 mr-1" />}
                                  {m.role.toLowerCase()}
                                </Badge>
                                {getRolesForUser(m.user_id).map((r: any) => (
                                  <Badge key={r.id} variant="secondary" className="max-w-full gap-1.5 whitespace-normal text-xs">
                                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: r.color }} aria-hidden="true" />
                                    <span className="break-words">{r.name}</span>
                                  </Badge>
                                ))}
                              </div>
                            </td>
                            <td className="order-2 block xl:table-cell xl:px-3 xl:py-3 xl:align-top">
                              <div className="flex shrink-0 justify-end gap-1">
                                {m.role === "ADMIN" ? (
                                  <Button size="icon" variant="outline" className="h-8 w-8 shrink-0" onClick={() => toggleMemberRole(m.id)} title={t("uiGuildSettings.demoteToMember")} aria-label={`${t("uiGuildSettings.demoteToMember")} : ${m.user?.name}`}>
                                    <ChevronDown className="h-4 w-4" />
                                  </Button>
                                ) : (
                                  <Button size="icon" variant="outline" className="h-8 w-8 shrink-0 border-primary/30 text-primary hover:bg-primary/10" onClick={() => toggleMemberRole(m.id)} title={t("uiGuildSettings.promoteToAdmin")} aria-label={`${t("uiGuildSettings.promoteToAdmin")} : ${m.user?.name}`}>
                                    <ChevronUp className="h-4 w-4" />
                                  </Button>
                                )}
                                {m.user_id !== currentUser.id && (
                                  <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0 text-destructive hover:text-destructive" onClick={() => removeMember(m.id)} title={t("uiGuildSettings.removeMember")} aria-label={`${t("uiGuildSettings.removeMember")} : ${m.user?.name}`}>
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* ── Custom Roles ── */}
              {activeTab === "roles" && (
                <div className="space-y-10 max-w-3xl">
                  <GuildBadgesSettings guildId={guildId} />
                  <div className="max-w-lg">
                    <EntityRolesManager entityType="guild" entityId={guildId} members={members} definitions={false} />
                  </div>
                </div>
              )}

              {/* ── Services ── */}
              {activeTab === "services" && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <Section title={`Guild Services (${guildServices.length})`} icon={<Briefcase className="h-5 w-5" />}><span /></Section>
                    <Dialog open={createSvcOpen} onOpenChange={setCreateSvcOpen}>
                      <DialogTrigger asChild><Button size="sm"><Plus className="h-4 w-4 mr-1" /> {t("uiGuildSettings.newService")}</Button></DialogTrigger>
                      <DialogContent>
                        <DialogHeader><DialogTitle>{t("uiGuildSettings.createServiceFor")} {guild.name}</DialogTitle></DialogHeader>
                        <div className="space-y-4 mt-2">
                          <div><label className="text-sm font-medium mb-1 block">{t("uiGuildSettings.title")}</label><Input value={svcTitle} onChange={(e) => setSvcTitle(e.target.value)} placeholder={t("uiGuildSettings.serviceTitle")} maxLength={120} /></div>
                          <div><label className="text-sm font-medium mb-1 block">{t("uiGuildSettings.description")}</label><Textarea value={svcDesc} onChange={(e) => setSvcDesc(e.target.value)} maxLength={500} className="resize-none" /></div>
                          <ImageUpload label={t("uiGuildSettings.imageOptional")} currentImageUrl={svcImageUrl} onChange={setSvcImageUrl} aspectRatio="16/9" description={t("uiGuildSettings.serviceCoverImage")} />
                          <div className="grid grid-cols-2 gap-3">
                            <div><label className="text-sm font-medium mb-1 block">{t("uiGuildSettings.durationMin")}</label><Input type="number" value={svcDuration} onChange={(e) => setSvcDuration(e.target.value)} min={15} /></div>
                            <div><label className="text-sm font-medium mb-1 block">{t("uiGuildSettings.priceShownAsCoinsToClients")}</label><Input type="number" value={svcPrice} onChange={(e) => setSvcPrice(e.target.value)} min={0} /></div>
                          </div>
                          <div><label className="text-sm font-medium mb-1 block">{t("uiGuildSettings.onlineLocation")}</label>
                            <Select value={svcLocationType} onValueChange={(v) => setSvcLocationType(v as OnlineLocationType)}>
                              <SelectTrigger><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value={OnlineLocationType.JITSI}>Jitsi</SelectItem>
                                <SelectItem value={OnlineLocationType.ZOOM}>{t("uiGuildSettings.zoom")}</SelectItem>
                                <SelectItem value={OnlineLocationType.OTHER}>{t("uiGuildSettings.other")}</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <Button onClick={createGuildService} disabled={!svcTitle.trim()} className="w-full">{t("uiGuildSettings.createService")}</Button>
                        </div>
                      </DialogContent>
                    </Dialog>
                  </div>

                  {guildServices.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{t("uiGuildSettings.noServicesYetCreateOneAbove")}</p>
                  ) : (
                    <div className="space-y-3">
                      {guildServices.map((svc: any) => (
                        <div key={svc.id} className="flex items-center justify-between rounded-lg border border-border bg-card p-4">
                          <div>
                            <Link to={`/services/${svc.id}`} className="text-sm font-medium hover:text-primary transition-colors">{svc.title}</Link>
                            <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                              <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{svc.duration_minutes} min</span>
                              <span className="flex items-center gap-1"><Euro className="h-3 w-3" />{(!svc.price_amount || svc.price_amount === 0) ? t("uiGuildSettings.free") : `€${svc.price_amount}`}</span>
                              <span className="flex items-center gap-1"><Video className="h-3 w-3" />{svc.online_location_type?.toLowerCase()}</span>
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            <Badge className={svc.is_active ? "bg-primary/10 text-primary border-0" : "bg-muted text-muted-foreground border-0"}>
                              {svc.is_active ? t("uiGuildSettings.active") : t("uiGuildSettings.paused")}
                            </Badge>
                            <Switch checked={svc.is_active} onCheckedChange={() => toggleServiceActive(svc)} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* ── Services Display ── */}
              {activeTab === "services-display" && (
                <GuildServicesDisplayTab guildId={guildId} members={members} />
              )}

              {/* ── Availability ── */}
              {activeTab === "availability" && (
                <div className="space-y-5 max-w-lg">
                  <Section title={t("uiGuildSettings.unitAvailability")} icon={<CalendarDays className="h-5 w-5" />}>
                    <p className="text-sm text-muted-foreground mb-4">
                      {t("uiGuildSettings.configureWhenThisGuildIsAvailable")}
                    </p>
                    <UnitAvailabilityEditor unitType="GUILD" unitId={guildId} />
                  </Section>
                </div>
              )}

              {/* ── Quests & Pods Defaults ── */}
              {activeTab === "defaults" && (
                <div className="space-y-6 max-w-lg">
                  <Section title={t("uiGuildSettings.podAccessPolicy")} icon={<Settings className="h-5 w-5" />}>
                    <p className="text-sm text-muted-foreground mb-3">{t("uiGuildSettings.whenPodsAreCreatedFromThis")}</p>
                    <Select value={podAccessPolicy} onValueChange={(v) => setPodAccessPolicy(v as any)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="OPEN">{t("uiGuildSettings.openToAllUsers")}</SelectItem>
                        <SelectItem value="GUILD_MEMBERS">{t("uiGuildSettings.onlyGuildMembers")}</SelectItem>
                        <SelectItem value="INVITE_ONLY">{t("uiGuildSettings.inviteOnly")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </Section>

                  <Separator />

                  <Section title={t("uiGuildSettings.defaultQuestTopics")} icon={<Hash className="h-5 w-5" />}>
                    <p className="text-sm text-muted-foreground mb-2">{t("uiGuildSettings.preSelectTheseTopicsWhenCreating")}</p>
                    <div className="flex flex-wrap gap-2 p-3 rounded-lg border border-border bg-card max-h-40 overflow-y-auto">
                      {allTopics.map((t: any) => (
                        <label key={t.id} className="flex items-center gap-1.5 cursor-pointer">
                          <Checkbox checked={defaultQuestTopics.includes(t.id)} onCheckedChange={() => toggleDefaultQuestTopic(t.id)} />
                          <span className="text-sm">{t.name}</span>
                        </label>
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">{defaultQuestTopics.length} selected</p>
                  </Section>

                  <Section title={t("uiGuildSettings.defaultQuestTerritories")} icon={<MapPin className="h-5 w-5" />}>
                    <p className="text-sm text-muted-foreground mb-2">{t("uiGuildSettings.preSelectTheseTerritoriesWhenCreating")}</p>
                    <div className="flex flex-wrap gap-2 p-3 rounded-lg border border-border bg-card">
                      {allTerritories.map((t: any) => (
                        <label key={t.id} className="flex items-center gap-1.5 cursor-pointer">
                          <Checkbox checked={defaultQuestTerritories.includes(t.id)} onCheckedChange={() => toggleDefaultQuestTerritory(t.id)} />
                          <span className="text-sm">{t.name} <span className="text-muted-foreground text-xs">({t.level?.toLowerCase()})</span></span>
                        </label>
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">{defaultQuestTerritories.length} selected</p>
                  </Section>

                  <Separator />

                  <Section title={t("uiGuildSettings.ocuDefaultForNewQuests")} icon={<Settings className="h-5 w-5" />}>
                    <p className="text-sm text-muted-foreground mb-3">
                      {t("uiGuildSettings.whenEnabledAllNewQuestsCreated")}
                    </p>
                    <div className="flex items-center justify-between rounded-lg border border-border p-3 bg-card">
                      <div>
                        <p className="text-sm font-medium">{t("uiGuildSettings.enableOcuByDefault")}</p>
                        <p className="text-xs text-muted-foreground">{t("uiGuildSettings.homogenizeContributionTrackingAcrossGuildQuests")}</p>
                      </div>
                      <Switch checked={ocuDefaultEnabled} onCheckedChange={setOcuDefaultEnabled} />
                    </div>
                  </Section>

                  <Button onClick={async () => {
                    await supabase.from("guilds").update({ ocu_default_enabled: ocuDefaultEnabled } as any).eq("id", guildId);
                    qc.invalidateQueries({ queryKey: ["guild-settings", guildId] });
                    toast({ title: t("uiGuildSettings.questPodDefaultsSaved") });
                  }}><Save className="h-4 w-4 mr-2" /> {t("uiGuildSettings.saveDefaults")}</Button>
                </div>
              )}

              {/* ── Documents ── */}
              {activeTab === "documents" && (
                <div className="space-y-6 max-w-lg">
                  <Section title={t("uiGuildSettings.guildDocuments")} icon={<Briefcase className="h-5 w-5" />}>
                    <p className="text-sm text-muted-foreground mb-4">{t("uiGuildSettings.uploadDocumentsResourcesAndFilesFor")}</p>
                    <AttachmentList targetType={AttachmentTargetType.GUILD} targetId={guild.id} />
                    <div className="mt-4">
                      <AttachmentUpload targetType={AttachmentTargetType.GUILD} targetId={guild.id} />
                    </div>
                  </Section>
                </div>
              )}

              {/* ── Billing / Unit Wallet ── */}
              {activeTab === "billing" && (
                <div className="space-y-6">
                  <UnitWalletTab
                    unitType="GUILD"
                    unitId={guildId}
                    unitName={guild.name}
                    creditsBalance={(guild as any).credits_balance ?? 0}
                  />
                  <GuildMembershipIncome guildId={guildId} />
                  <GuildGiveBackReceived guildId={guildId} />
                </div>
              )}

              {/* ── Partnerships ── */}
              {activeTab === "seats" && <EntityMemberships entityType="GUILD" entityId={guildId} />}
              {activeTab === "partnerships" && (
                <div className="space-y-10">
                  <EntityLinksPanel entityType="GUILD" entityId={guildId} />
                  <PartnershipsTab entityType="GUILD" entityId={guildId} isAdmin={true} />
                </div>
              )}

              {/* ── Website ── */}
              {activeTab === "access" && <GuildAccessSettings guild={guild} />}

              {activeTab === "website" && (
                <div className="space-y-6">
                  <FeedpointVisibilitySettings ownerType="guild" ownerId={guildId} />
                  <WebVisibilityEditor entityTable="guilds" entityId={guildId} />
                  <SiteCodeManager ownerType="guild" ownerId={guildId} />
                </div>
              )}

              {/* ── MCP Agents ── */}
              {activeTab === "mcp" && (
                <GuildMcpTokensPanel guildId={guildId} guildName={guild.name} />
              )}

              {/* ── AI Agent (RAG + channels) ── */}
              {activeTab === "agent" && (
                <GuildAgentSettingsPanel guildId={guildId} guildName={guild.name} />
              )}




            </motion.div>
          </div>
        </div>
      </div>
    </FrenchTextOverlay></PageShell>
  );
}

// ── Helper ──
/** Lets Space2 read this guild as a physical place (its gallery) rather than as a simple organisation. */
function PhysicalPlaceSection({ guildId, initial, onSaved }: { guildId: string; initial: boolean; onSaved: () => void }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [value, setValue] = useState(initial);
  const [saving, setSaving] = useState(false);

  const toggle = async (next: boolean) => {
    setValue(next);
    setSaving(true);
    const { error } = await supabase.from("guilds").update({ is_physical_place: next } as any).eq("id", guildId);
    setSaving(false);
    if (error) { setValue(!next); toast({ title: t("guildSettings.physicalPlace.failed"), variant: "destructive" }); return; }
    toast({ title: t("guildSettings.physicalPlace.saved") });
    onSaved();
  };

  return (
    <Section title={t("guildSettings.physicalPlace.title")} icon={<MapPin className="h-5 w-5" />}>
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <p className="text-sm font-medium">{t("guildSettings.physicalPlace.label")}</p>
          <p className="text-xs text-muted-foreground">{t("guildSettings.physicalPlace.help")}</p>
        </div>
        <Switch checked={value} disabled={saving} onCheckedChange={toggle} />
      </div>
    </Section>
  );
}

function Section({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="font-display text-lg font-semibold flex items-center gap-2 mb-3">{icon} {title}</h3>
      {children}
    </div>
  );
}

// ── Guild Feature Suggestion Box ──
function GuildFeatureSuggestionBox({ guildId, userId }: { guildId: string; userId: string }) {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const { toast } = useToast();

  const handleSubmit = async () => {
    if (!text.trim()) return;
    setSending(true);
    try {
      await supabase.from("feature_suggestions").insert({
        user_id: userId || null,
        original_text: text.trim(),
        source: "GUILD",
        status: "NEW",
        user_explicit: true,
        tags: [guildId],
      } as any);
      toast({ title: t("uiGuildSettings.suggestionSentThankYou") });
      setText("");
    } catch {
      toast({ title: t("uiGuildSettings.somethingWentWrong"), variant: "destructive" });
    } finally {
      setSending(false);
    }
  };

  return (
    <Section title={t("uiGuildSettings.suggestAFeature")} icon={<Puzzle className="h-5 w-5" />}>
      <p className="text-sm text-muted-foreground mb-3">
        {t("uiGuildSettings.haveAnIdeaToImproveThis")}
      </p>
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={t("uiGuildSettings.describeAFeatureYouDLike")}
        className="min-h-[100px] resize-none"
        maxLength={1000}
      />
      <Button
        onClick={handleSubmit}
        disabled={sending || !text.trim()}
        variant="outline"
        size="sm"
        className="mt-3"
      >
        {sending ? t("uiGuildSettings.sending") : t("uiGuildSettings.submitSuggestion")}
      </Button>
    </Section>
  );
}

/** Services Display settings — toggle visibility of member services with search */
function GuildServicesDisplayTab({ guildId, members }: { guildId: string; members: any[] }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");

  const memberUserIds = members.map((m: any) => m.user_id);
  const { data: memberServices } = useQuery({
    queryKey: ["guild-member-services-display", guildId, memberUserIds],
    queryFn: async () => {
      if (memberUserIds.length === 0) return [];
      const { data } = await supabase
        .from("services")
        .select("id, title, description, price_amount, provider_user_id, is_active")
        .in("provider_user_id", memberUserIds)
        .eq("is_deleted", false)
        .eq("is_active", true);
      return data ?? [];
    },
    enabled: memberUserIds.length > 0,
  });

  const providerIds = [...new Set((memberServices ?? []).map((s: any) => s.provider_user_id).filter(Boolean))];
  const { data: providerProfiles } = useQuery({
    queryKey: ["provider-profiles-guild-svc-vis", providerIds],
    queryFn: async () => {
      if (providerIds.length === 0) return [];
      const { data } = await supabase.from("profiles").select("user_id, name").in("user_id", providerIds as string[]);
      return data ?? [];
    },
    enabled: providerIds.length > 0,
  });
  const profileMap = new Map((providerProfiles ?? []).map((p: any) => [p.user_id, p.name]));

  const { data: visibilityRows, refetch: refetchVis } = useQuery({
    queryKey: ["guild-service-visibility", guildId],
    queryFn: async () => {
      const { data } = await supabase
        .from("guild_service_visibility")
        .select("service_id, is_visible")
        .eq("guild_id", guildId);
      return data ?? [];
    },
  });
  const visMap = new Map((visibilityRows ?? []).map((v: any) => [v.service_id, v.is_visible]));

  const toggleVisibility = async (serviceId: string, currentlyVisible: boolean) => {
    const newVisible = !currentlyVisible;
    const { error } = await supabase
      .from("guild_service_visibility")
      .upsert(
        { guild_id: guildId, service_id: serviceId, is_visible: newVisible } as any,
        { onConflict: "guild_id,service_id" }
      );
    if (error) {
      toast({ title: t("uiGuildSettings.failedToUpdateVisibility"), variant: "destructive" });
      return;
    }
    refetchVis();
    qc.invalidateQueries({ queryKey: ["services-for-guild", guildId] });
    toast({ title: newVisible ? t("uiGuildSettings.serviceShown") : t("uiGuildSettings.serviceHidden") });
  };

  const services = memberServices ?? [];
  const filtered = search.trim()
    ? services.filter((s: any) => {
        const q = search.toLowerCase();
        const providerName = profileMap.get(s.provider_user_id) ?? "";
        return matchesSearch(s.title, q) || matchesSearch(providerName, q);
      })
    : services;

  return (
    <div className="space-y-5 max-w-lg">
      <Section title={t("uiGuildSettings.memberServicesDisplay")} icon={<ShoppingBag className="h-5 w-5" />}>
        <p className="text-sm text-muted-foreground mb-4">
          {t("uiGuildSettings.servicesFromGuildMembersAreEligible")}
        </p>

        {services.length > 3 && (
          <div className="relative mb-4">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("uiGuildSettings.searchServicesOrProviders")}
              className="pl-9"
            />
          </div>
        )}

        {services.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("uiGuildSettings.noEligibleMemberServicesFound")}</p>
        ) : filtered.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("uiGuildSettings.noServicesMatchYourSearch")}</p>
        ) : (
          <div className="space-y-2">
            {filtered.map((svc: any) => {
              const isVisible = visMap.get(svc.id) !== false;
              return (
                <div key={svc.id} className="flex items-center gap-3 rounded-lg border border-border bg-card p-3">
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm truncate">{svc.title}</p>
                    <p className="text-xs text-muted-foreground">
                      by {profileMap.get(svc.provider_user_id ?? "") ?? t("uiGuildSettings.unknown")}
                      {svc.price_amount != null && ` · €${svc.price_amount}`}
                    </p>
                  </div>
                  <Button
                    variant={isVisible ? "outline" : "ghost"}
                    size="sm"
                    className="shrink-0 gap-1.5"
                    onClick={() => toggleVisibility(svc.id, isVisible)}
                  >
                    {isVisible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4 text-muted-foreground" />}
                    {isVisible ? t("uiGuildSettings.shown") : t("uiGuildSettings.hidden")}
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </Section>
    </div>
  );
}
