import { useState, useEffect, useMemo } from "react";
import { ResponsiveSettingsNav } from "@/components/ResponsiveSettingsNav";

import { resolveTab, spaceUrlForSettingsTab } from "@/lib/tabAliases";

import { useTranslation } from "react-i18next";

import { useDocumentTitle } from "@/hooks/useDocumentTitle";

import { usePersona } from "@/hooks/usePersona";

import { clearAllHints } from "@/components/onboarding/ContextualHint";

import { useEconomyModal } from "@/components/onboarding/EconomyOnboarding";

import type { PersonaType } from "@/lib/personaLabels";

import { LEXICON_MODES, type LexiconMode } from "@/lib/personaLabels";

import { Link, Navigate, useSearchParams } from "react-router-dom";

import { motion } from "framer-motion";

import { Shield, UserCircle, Hash, Bell, Eye, EyeOff, Plug, Lock, Save, Trash2, Pencil, MapPin, Compass, Globe, ToggleLeft, ToggleRight, ExternalLink, Loader2, Package, CheckCircle, Crown, Check, ArrowRight, Download, AlertTriangle, Sparkles, TrendingDown, Languages, CalendarSync, History, Leaf } from "lucide-react";
import { Button } from "@/components/ui/button";

import { Input } from "@/components/ui/input";

import { Textarea } from "@/components/ui/textarea";

import { Badge } from "@/components/ui/badge";

import { Switch } from "@/components/ui/switch";

import { Checkbox } from "@/components/ui/checkbox";

import { Separator } from "@/components/ui/separator";

import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";

import { PageShell } from "@/components/PageShell";

import { FrenchTextOverlay } from "@/components/onboarding/FrenchTextOverlay";

import { ImageUpload } from "@/components/ImageUpload";

import { useCurrentUser } from "@/hooks/useCurrentUser";

import { useAuth } from "@/hooks/useAuth";


import { useToast } from "@/hooks/use-toast";

import { useQuery, useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";

import { useTopics, useTerritories } from "@/hooks/useSupabaseData";

import { UserRole, OnlineLocationType } from "@/types/enums";

import type { Service } from "@/types";

import { SocialLinksEdit, normalizeUrl as normUrl } from "@/components/SocialLinks";

import { AddTerritoryDialog } from "@/components/AddTerritoryDialog";

import { HOUSE_DEFINITIONS, getHouseLabel, getHouseIcon, defaultUniverseForPersona } from "@/lib/universeMapping";

import type { AvailabilityRule, AvailabilityException } from "@/types";

import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";

import { AIWriterButton } from "@/components/AIWriterButton";

import { LanguageSettingsTab } from "@/components/LanguageSettingsTab";

import { CalendarSyncTab } from "@/components/CalendarSyncTab";

import { ProfileMaskingSettings } from "@/components/ProfileMaskingSettings";

import { ActivityHistoryTab } from "@/components/ActivityHistoryTab";

import { StripeConnectSection } from "@/components/StripeConnectSection";

import { SiteCodeManager } from "@/components/website/SiteCodeManager";

import { FeedpointVisibilitySettings } from "@/components/website/FeedpointVisibilitySettings";
import { MyUseCaseSignals } from "@/components/settings/MyUseCaseSignals";

import { IcsFeedsManager } from "@/components/IcsFeedsManager";

import { GiveBackSettingsSection } from "@/components/giveback/GiveBackSettingsSection";

import { NotificationSettingsPanel } from "@/components/settings/NotificationSettingsPanel";

import { Heart } from "lucide-react";


type SettingsTab = { key: string; label: string; icon: React.ComponentType<{ className?: string }> };
type SettingsGroup = { groupLabel: string; groupIcon: React.ComponentType<{ className?: string }>; tabs: SettingsTab[] };

// Cinq groupes (lot 4 de l'audit du 11/12, recommandations validées par PA) : favoris et parrainages ont rejoint
// « Mon espace », comme les XP et crédits ; les alertes de la plateforme sont dans le super admin.
const SETTINGS_GROUPS: SettingsGroup[] = [
  {
    groupLabel: "settings.groupProfileShort",
    groupIcon: UserCircle,
    tabs: [
      { key: "profile", label: "settings.profile", icon: UserCircle },
      { key: "persona", label: "settings.personaPrefs", icon: Compass },
      { key: "language", label: "settings.language", icon: Languages },
      { key: "houses", label: "settings.houses", icon: Hash },
    ],
  },
  {
    groupLabel: "settings.groupNotifications",
    groupIcon: Bell,
    tabs: [
      { key: "notifications", label: "settings.notifications", icon: Bell },
    ],
  },
  {
    groupLabel: "settings.groupVisibility",
    groupIcon: Eye,
    tabs: [
      { key: "privacy", label: "settings.privacy", icon: Eye },
      { key: "website", label: "settings.website", icon: Globe },
    ],
  },
  {
    groupLabel: "settings.groupPaymentsConnections",
    groupIcon: Plug,
    tabs: [
      { key: "apps", label: "settings.apps", icon: Plug },
      { key: "giveback", label: "settings.giveback", icon: Heart },
      { key: "calendar", label: "settings.calendar", icon: CalendarSync },
    ],
  },
  {
    groupLabel: "settings.groupAccountData",
    groupIcon: Shield,
    tabs: [
      { key: "account", label: "settings.account", icon: Shield },
      { key: "history", label: "settings.activityHistory", icon: History },
    ],
  },
];

const ALL_TABS = SETTINGS_GROUPS.flatMap((g) => g.tabs);

// Find which group a tab belongs to
function groupForTab(tabKey: string): string {
  return SETTINGS_GROUPS.find((g) => g.tabs.some((t) => t.key === tabKey))?.groupLabel ?? "";
}

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export default function SettingsPage() {
  const { t, i18n } = useTranslation();
  useDocumentTitle(t("pageTitles.myHub"));
  const { setOpen: setEconomyOpen } = useEconomyModal();
  const currentUser = useCurrentUser();
  const { persona, updatePersona, lexiconOverride, setLexiconOverride } = usePersona();
  const { user: authUser, updatePassword, signOut, refreshProfile } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  // DB-sourced topics & territories
  const { data: dbTopics = [] } = useTopics();
  const { data: dbTerritories = [] } = useTerritories();



  // Ce qui n'est pas un réglage (quêtes, guildes, services, réservations, portefeuille, contributions…) vit dans
  // « Mon espace » : l'ancienne adresse y mène (décision de PA du 2026-12-11).
  const movedToSpace = spaceUrlForSettingsTab(searchParams);
  // Un ancien nom mène à l'onglet actuel, un nom inconnu au profil : voir src/lib/tabAliases.ts.
  const activeTab = resolveTab("me", searchParams.get("tab")).tab;
  const setActiveTab = (tab: string) => setSearchParams({ tab }, { replace: true });

  // ── Profile state (sourced from Supabase auth profile, NOT mock) ──
  const [name, setName] = useState(authUser?.name ?? currentUser.name);
  const [headline, setHeadline] = useState("");
  const [bio, setBio] = useState("");
  const [avatarUrl, setAvatarUrl] = useState(authUser?.avatarUrl ?? "");
  const [role, setRole] = useState<UserRole>(currentUser.role);
  const [profileLoaded, setProfileLoaded] = useState(false);

  // Social links state
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [twitterUrl, setTwitterUrl] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [instagramUrl, setInstagramUrl] = useState("");

  // Load full profile from Supabase on mount so we get headline/bio/social
  useEffect(() => {
    if (!authUser?.id) return;
    supabase
      .from("profiles")
      .select("name, headline, bio, avatar_url, role, website_url, twitter_url, linkedin_url, instagram_url, filter_by_houses")
      .eq("user_id", authUser.id)
      .single()
      .then(({ data }) => {
        if (data) {
          setName(data.name || "");
          setHeadline(data.headline || "");
          setBio(data.bio || "");
          setAvatarUrl(data.avatar_url || "");
          setRole((data.role as UserRole) || UserRole.GAMECHANGER);
          setWebsiteUrl((data as any).website_url || "");
          setTwitterUrl((data as any).twitter_url || "");
          setLinkedinUrl((data as any).linkedin_url || "");
          setInstagramUrl((data as any).instagram_url || "");
          setUsePrefs((data as any).filter_by_houses ?? false);
          setProfileLoaded(true);
        }
      });
  }, [authUser?.id]);

  // ── Account state ──
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [pwLoading, setPwLoading] = useState(false);

  // ── Houses state (loaded from DB) ──
  const { data: myUserTopics } = useQuery({
    queryKey: ["user-topics", authUser?.id],
    queryFn: async () => {
      const { data } = await supabase.from("user_topics").select("topic_id").eq("user_id", authUser!.id);
      return (data ?? []).map((r: any) => r.topic_id);
    },
    enabled: !!authUser?.id,
  });
  const { data: myUserTerritories } = useQuery({
    queryKey: ["user-territories", authUser?.id],
    queryFn: async () => {
      const { data } = await supabase.from("user_territories").select("territory_id").eq("user_id", authUser!.id);
      return (data ?? []).map((r: any) => r.territory_id);
    },
    enabled: !!authUser?.id,
  });
  const [selectedTopics, setSelectedTopics] = useState<string[]>([]);
  const [selectedTerritories, setSelectedTerritories] = useState<string[]>([]);
  const [usePrefs, setUsePrefs] = useState(true);

  // Sync selected topics/territories when loaded from DB
  useEffect(() => {
    if (myUserTopics) setSelectedTopics(myUserTopics);
  }, [myUserTopics]);
  useEffect(() => {
    if (myUserTerritories) setSelectedTerritories(myUserTerritories);
  }, [myUserTerritories]);

  // ── Privacy state (synced with user model) ──
  const [showXp, setShowXp] = useState(currentUser.showXpPublicly !== false);
  const [showCi, setShowCi] = useState(currentUser.showContributionIndexPublicly !== false);
  const [showAchievements, setShowAchievements] = useState(currentUser.showAchievementsPublicly !== false);
  const [showServices, setShowServices] = useState(currentUser.showServicesPublicly !== false);
  const [allowFollow, setAllowFollow] = useState(currentUser.allowFollows !== false);
  const [allowWallComments, setAllowWallComments] = useState(currentUser.allowProfileComments !== false);
  // Visible sur les sites publics (site d'une guilde, page Partenaires) : profiles.public_visibility, privé par défaut.
  const [onPublicSites, setOnPublicSites] = useState(false);
  useEffect(() => {
    if (!currentUser.id) return;
    supabase.from("profiles").select("public_visibility").eq("user_id", currentUser.id).maybeSingle()
      .then(({ data }) => setOnPublicSites((data as any)?.public_visibility === "public"));
  }, [currentUser.id]);
  const updatePublicSites = async (value: boolean) => {
    setOnPublicSites(value);
    if (currentUser.id) {
      await supabase.from("profiles").update({ public_visibility: value ? "public" : "private" } as any).eq("user_id", currentUser.id);
    }
  };

  // Sync privacy changes to DB + local state
  const updatePrivacy = async (field: keyof typeof currentUser, value: boolean, setter: (v: boolean) => void, dbColumn?: string) => {
    setter(value);
    (currentUser as any)[field] = value;
    if (dbColumn && currentUser.id) {
      await supabase.from("profiles").update({ [dbColumn]: value } as any).eq("user_id", currentUser.id);
    }
  };

  // ── Services state (no longer using mock) ──


  // ── Data export & deletion ──
  const [exportLoading, setExportLoading] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteStep, setDeleteStep] = useState(0);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");

  // ── Handlers ──
  const handleChangePassword = async () => {
    if (newPw !== confirmPw) { toast({ title: t("uiSettingsPage.passwordsDonTMatch"), variant: "destructive" }); return; }
    if (newPw.length < 6) { toast({ title: t("uiSettingsPage.passwordMustBeAtLeast6"), variant: "destructive" }); return; }
    setPwLoading(true);
    const { error } = await updatePassword(newPw);
    setPwLoading(false);
    if (error) toast({ title: t("uiSettingsPage.error"), description: error, variant: "destructive" });
    else { toast({ title: t("uiSettingsPage.passwordUpdated") }); setCurrentPw(""); setNewPw(""); setConfirmPw(""); }
  };

  const [profileSaving, setProfileSaving] = useState(false);

  const handleSaveProfile = async () => {
    if (!authUser) return;
    setProfileSaving(true);
    const normalizeUrl = (url: string) => {
      const t = url.trim();
      if (!t) return null;
      return /^https?:\/\//i.test(t) ? t : `https://${t}`;
    };
    const updates: Record<string, unknown> = {
      name: name.trim() || currentUser.name,
      headline: headline.trim() || null,
      bio: bio.trim() || null,
      avatar_url: avatarUrl.trim() || null,
      role,
      website_url: normalizeUrl(websiteUrl),
      twitter_url: normalizeUrl(twitterUrl),
      linkedin_url: normalizeUrl(linkedinUrl),
      instagram_url: normalizeUrl(instagramUrl),
    };
    const { error } = await supabase
      .from("profiles")
      .update(updates as any)
      .eq("user_id", authUser.id);
    setProfileSaving(false);
    if (error) {
      toast({ title: t("uiSettingsPage.saveFailed"), description: error.message, variant: "destructive" });
      return;
    }
    // Save topic/territory relations to DB
    // Delete existing, then insert new
    if (authUser?.id) {
      await supabase.from("user_topics").delete().eq("user_id", authUser.id);
      if (selectedTopics.length > 0) {
        await supabase.from("user_topics").insert(
          selectedTopics.map((topicId) => ({ user_id: authUser.id, topic_id: topicId }))
        );
      }
      // Fetch previous territory associations to diff follows
      const { data: prevUt } = await supabase.from("user_territories").select("territory_id").eq("user_id", authUser.id);
      const prevTerritoryIds = new Set((prevUt ?? []).map((r: any) => r.territory_id));
      const newTerritoryIds = new Set(selectedTerritories);

      await supabase.from("user_territories").delete().eq("user_id", authUser.id);
      if (selectedTerritories.length > 0) {
        await supabase.from("user_territories").insert(
          selectedTerritories.map((territoryId) => ({ user_id: authUser.id, territory_id: territoryId }))
        );
      }

      // Remove follows for territories that were removed (trigger handles new inserts)
      const removedTerritories = [...prevTerritoryIds].filter((id) => !newTerritoryIds.has(id));
      if (removedTerritories.length > 0) {
        await supabase
          .from("follows")
          .delete()
          .eq("follower_id", authUser.id)
          .eq("target_type", "TERRITORY")
          .in("target_id", removedTerritories);
      }
      qc.invalidateQueries({ queryKey: ["user-topics"] });
      qc.invalidateQueries({ queryKey: ["user-territories"] });
    }
    // Refresh auth context so nav reflects updated name/avatar
    await refreshProfile();
    toast({ title: t("uiSettingsPage.profileUpdated") });
  };

  const toggleTopic = (id: string) => setSelectedTopics((p) => p.includes(id) ? p.filter((x) => x !== id) : [...p, id]);
  const toggleTerritory = (id: string) => setSelectedTerritories((p) => p.includes(id) ? p.filter((x) => x !== id) : [...p, id]);



  if (movedToSpace) return <Navigate to={movedToSpace} replace />;

  const currentTab = SETTINGS_GROUPS.flatMap((g) => g.tabs).find((tab) => tab.key === activeTab);
  return (
    <PageShell><FrenchTextOverlay>
      <div className="max-w-5xl mx-auto">
        <h1 className="font-display text-2xl font-bold mb-6">{t("settings.title")}</h1>

        <div className="flex flex-col md:flex-row gap-6">
          {/* Sidebar nav — grouped */}
          <ResponsiveSettingsNav className="md:w-56 shrink-0" listClassName="space-y-3" current={currentTab ? t(currentTab.label) : null} icon={currentTab?.icon}>
            {SETTINGS_GROUPS.map((group) => {
              const isGroupActive = group.tabs.some((t) => t.key === activeTab);
              return (
                <div key={group.groupLabel}>
                  <p className="px-3 py-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {t(group.groupLabel)}
                  </p>
                  <div className="space-y-0.5">
                    {group.tabs.map((tab) => (
                      <button
                        key={tab.key}
                        onClick={() => setActiveTab(tab.key)}
                        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors text-left ${
                          activeTab === tab.key
                            ? "bg-primary text-primary-foreground"
                            : "text-muted-foreground hover:bg-muted hover:text-foreground"
                        }`}
                      >
                        <tab.icon className="h-4 w-4 shrink-0" />
                        {t(tab.label)}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </ResponsiveSettingsNav>

          {/* Content */}
          <div className="flex-1 min-w-0">
            <motion.div key={activeTab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>

              {/* ── Persona ── */}
              {activeTab === "persona" && (
                <div className="space-y-6">
                  <Section title={t("uiSettingsPage.howDoYouPrimarilyUseThis")} icon={<Compass className="h-5 w-5" />}>
                    <p className="text-sm text-muted-foreground mb-4">{t("uiSettingsPage.thisAdaptsLabelsAndSuggestionsAcross")}</p>
                    <div className="space-y-2 max-w-md">
                      {([
                        { value: "IMPACT" as PersonaType, label: t("uiSettingsPage.mainlyForImpactWorkMissions"), desc: t("uiSettingsPage.labelsLikeServicesGuildsQuestsMissions") },
                        { value: "CREATIVE" as PersonaType, label: t("uiSettingsPage.mainlyForCreativeProjectsArt"), desc: t("uiSettingsPage.labelsLikeSkillSessionsCollectivesQuests") },
                        { value: "HYBRID" as PersonaType, label: t("uiSettingsPage.both"), desc: t("uiSettingsPage.aMixOfImpactAndCreative") },
                      ]).map((opt) => (
                        <button
                          key={opt.value}
                          onClick={() => updatePersona(opt.value, "manual")}
                          className={`w-full flex items-center gap-3 rounded-xl border-2 p-3 text-left transition-all ${
                            persona === opt.value ? "border-primary bg-primary/5 shadow-sm" : "border-border hover:border-primary/30"
                          }`}
                        >
                          <div className={`h-4 w-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                            persona === opt.value ? "border-primary bg-primary" : "border-muted-foreground/30"
                          }`}>
                            {persona === opt.value && <Check className="h-2.5 w-2.5 text-primary-foreground" />}
                          </div>
                          <div>
                            <p className="text-sm font-medium">{opt.label}</p>
                            <p className="text-xs text-muted-foreground">{opt.desc}</p>
                          </div>
                        </button>
                      ))}
                    </div>
                    {persona === "UNSET" && (
                      <p className="text-xs text-muted-foreground mt-3">{t("uiSettingsPage.noPersonaSetYetCompleteOnboarding")}</p>
                    )}
                   </Section>

                  <Separator />

                  <Section title={t("uiSettingsPage.worldLexiconToggle")} icon={<Globe className="h-5 w-5" />}>
                    <p className="text-sm text-muted-foreground mb-4">{t("uiSettingsPage.overrideTheUiLanguageWithoutChanging")}</p>
                    <div className="space-y-2 max-w-md">
                      {LEXICON_MODES.map((mode) => {
                        const isActive = lexiconOverride === mode.value || (!lexiconOverride && (
                          (persona === mode.value) || (persona === "UNSET" && mode.value === "NEUTRAL")
                        ));
                        return (
                          <button
                            key={mode.value}
                            onClick={() => {
                              // If selecting the mode that matches persona, clear override
                              if (mode.value === persona || (mode.value === "NEUTRAL" && persona === "UNSET")) {
                                setLexiconOverride(null);
                              } else {
                                setLexiconOverride(mode.value);
                              }
                              toast({ title: `Switched to ${mode.label}` });
                            }}
                            className={`w-full flex items-center gap-3 rounded-xl border-2 p-3 text-left transition-all ${
                              isActive ? "border-primary bg-primary/5 shadow-sm" : "border-border hover:border-primary/30"
                            }`}
                          >
                            <div className={`h-4 w-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                              isActive ? "border-primary bg-primary" : "border-muted-foreground/30"
                            }`}>
                              {isActive && <Check className="h-2.5 w-2.5 text-primary-foreground" />}
                            </div>
                            <div>
                              <p className="text-sm font-medium">{mode.label}</p>
                              <p className="text-xs text-muted-foreground">{mode.description}</p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    {lexiconOverride && (
                      <button onClick={() => { setLexiconOverride(null); toast({ title: t("uiSettingsPage.resetToPersonaDefault") }); }}
                        className="text-xs text-primary hover:underline mt-3">
                        {t("uiSettingsPage.resetToPersonaDefault")}
                      </button>
                    )}
                  </Section>

                  <Separator />

                  <Section title={t("uiSettingsPage.autoFilterByYourTopics")} icon={<Hash className="h-5 w-5" />}>
                    <p className="text-sm text-muted-foreground mb-3">{t("uiSettingsPage.whenEnabledExploreFeedAndSearch")}</p>
                    <div className="flex items-center gap-3">
                      <Switch
                        checked={usePrefs}
                        onCheckedChange={async (checked) => {
                          setUsePrefs(checked);
                          if (authUser?.id) {
                            await supabase.from("profiles").update({ filter_by_houses: checked } as any).eq("user_id", authUser.id);
                            toast({ title: checked ? t("uiSettingsPage.topicFilterEnabled") : t("uiSettingsPage.topicFilterDisabled") });
                          }
                        }}
                      />
                      <span className="text-sm font-medium">{t("uiSettingsPage.useMyTopicsAsDefaultFilters")}</span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-2">{t("uiSettingsPage.youCanAlwaysOverrideThisWith")}</p>
                  </Section>
                </div>
              )}

              {/* ── Account & Security ── */}
              {activeTab === "account" && (
                <div className="space-y-6">
                  <Section title={t("uiSettingsPage.email")} icon={<Shield className="h-5 w-5" />}>
                    <div className="flex items-center gap-3">
                      <Input value={authUser?.email || ""} disabled className="max-w-sm" />
                      <Badge variant="secondary">{t("uiSettingsPage.verified")}</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">{t("uiSettingsPage.contactSupportToChangeYourEmail")}</p>
                  </Section>

                  <Separator />

                  <Section title={t("uiSettingsPage.changePassword")} icon={<Lock className="h-5 w-5" />}>
                    <div className="space-y-3 max-w-sm">
                      <Input type="password" placeholder={t("uiSettingsPage.currentPassword")} value={currentPw} onChange={(e) => setCurrentPw(e.target.value)} />
                      <Input type="password" placeholder={t("uiSettingsPage.newPassword")} value={newPw} onChange={(e) => setNewPw(e.target.value)} />
                      <Input type="password" placeholder={t("uiSettingsPage.confirmNewPassword")} value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} />
                      <Button onClick={handleChangePassword} disabled={pwLoading || !newPw}>
                        {pwLoading ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Save className="h-4 w-4 mr-1" />} {t("uiSettingsPage.updatePassword")}
                      </Button>
                    </div>
                  </Section>

                  <Separator />

                  <Section title={t("uiSettingsPage.linkedAccounts")} icon={<Plug className="h-5 w-5" />}>
                    <p className="text-sm text-muted-foreground">{t("uiSettingsPage.emailPasswordSignInIsCurrently")}</p>
                  </Section>

                  <Separator />

                  <Section title={t("uiSettingsPage.exportMyData")} icon={<Download className="h-5 w-5" />}>
                    <p className="text-sm text-muted-foreground mb-3">{t("uiSettingsPage.downloadACopyOfAllYour")}</p>
                    <Button variant="outline" size="sm" disabled={exportLoading} onClick={async () => {
                      setExportLoading(true);
                      try {
                        const userId = authUser?.id;
                        if (!userId) return;
                        const [qRes, cRes, sRes, bRes] = await Promise.all([
                          supabase.from("quests").select("id, title, description, status, reward_xp").eq("created_by_user_id", userId),
                          supabase.from("comments").select("id, content, created_at, target_type, target_id").eq("author_id", userId),
                          supabase.from("services").select("id, title, description, price_amount, price_currency").eq("provider_user_id", userId).eq("is_deleted", false),
                          supabase.from("bookings").select("id, service_id, status, start_date_time, end_date_time").or(`requester_id.eq.${userId},provider_user_id.eq.${userId}`),
                        ]);
                        const exportData = {
                          user: { id: currentUser.id, name: currentUser.name, email: currentUser.email, role: currentUser.role },
                          quests: qRes.data ?? [],
                          comments: cRes.data ?? [],
                          services: sRes.data ?? [],
                          bookings: bRes.data ?? [],
                        };
                        const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement("a");
                        a.href = url;
                        a.download = `changethegame-data-${currentUser.id}.json`;
                        document.body.appendChild(a);
                        a.click();
                        document.body.removeChild(a);
                        URL.revokeObjectURL(url);
                        toast({ title: t("uiSettingsPage.dataExported"), description: t("uiSettingsPage.yourDataHasBeenDownloaded") });
                      } finally {
                        setExportLoading(false);
                      }
                    }}>
                      {exportLoading ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Download className="h-4 w-4 mr-1" />} {t("uiSettingsPage.exportMyData2")}
                    </Button>
                  </Section>

                  <Separator />

                  <Section title={t("uiSettingsPage.dangerZone")} icon={<Trash2 className="h-5 w-5 text-destructive" />}>
                    <p className="text-sm text-muted-foreground mb-3">{t("uiSettingsPage.permanentlyDeleteYourAccountAndAll")}</p>
                    <Button variant="destructive" size="sm" onClick={() => { setDeleteDialogOpen(true); setDeleteStep(0); setDeleteConfirmText(""); }}>
                      <Trash2 className="h-4 w-4 mr-1" /> {t("uiSettingsPage.deleteMyAccount")}
                    </Button>

                    <Dialog open={deleteDialogOpen} onOpenChange={(o) => { setDeleteDialogOpen(o); if (!o) { setDeleteStep(0); setDeleteConfirmText(""); } }}>
                      <DialogContent>
                        <DialogHeader>
                          <DialogTitle className="flex items-center gap-2 text-destructive">
                            <AlertTriangle className="h-5 w-5" /> {t("uiSettingsPage.deleteAccount")}
                          </DialogTitle>
                          <DialogDescription>{t("uiSettingsPage.thisWillPermanentlyRemoveYourAccount")}</DialogDescription>
                        </DialogHeader>

                        {deleteStep === 0 && (
                          <div className="space-y-4">
                            <p className="text-sm text-muted-foreground">{t("uiSettingsPage.thisWill")}</p>
                            <ul className="text-sm text-muted-foreground space-y-1 list-disc pl-5">
                              <li>{t("uiSettingsPage.deleteYourProfileServicesAndBookings")}</li>
                              <li>{t("uiSettingsPage.removeYourQuestsAndXpHistory")}</li>
                              <li>{t("uiSettingsPage.replaceYourNameWithDeletedUser")}</li>
                              <li>{t("uiSettingsPage.removeYouFromAllGuildsAnd")}</li>
                            </ul>
                            <Button variant="destructive" className="w-full" onClick={() => setDeleteStep(1)}>
                              {t("uiSettingsPage.deleteMyData")}
                            </Button>
                          </div>
                        )}

                        {deleteStep === 1 && (
                          <div className="space-y-4">
                            <p className="text-sm text-muted-foreground">
                              {t("uiSettingsPage.type")} <span className="font-mono font-semibold text-destructive">DELETE</span> {t("uiSettingsPage.toConfirmYouUnderstandThisIs")}
                            </p>
                            <Input
                              value={deleteConfirmText}
                              onChange={(e) => setDeleteConfirmText(e.target.value)}
                              placeholder={t("uiSettingsPage.typeDelete")}
                              className="font-mono"
                            />
                            <Button
                              variant="destructive"
                              className="w-full"
                              disabled={deleteConfirmText !== "DELETE"}
                              onClick={async () => {
                                // Sign out and let the user know — actual deletion requires backend support
                                setDeleteDialogOpen(false);
                                toast({ title: t("uiSettingsPage.accountDeletionRequested"), description: t("uiSettingsPage.yourDataWillBeRemovedYou") });
                                await signOut();
                              }}
                            >
                              {t("uiSettingsPage.iUnderstandDeletePermanently")}
                            </Button>
                          </div>
                        )}
                      </DialogContent>
                    </Dialog>
                  </Section>
                </div>
              )}

              {/* ── Profile & Identity ── */}
              {activeTab === "profile" && (
                <div className="space-y-6 max-w-lg">
                  <Section title={t("uiSettingsPage.profile")} icon={<UserCircle className="h-5 w-5" />}>
                    <div className="space-y-4">
                      <ImageUpload label={t("uiSettingsPage.avatar")} currentImageUrl={avatarUrl || undefined} onChange={(url) => setAvatarUrl(url ?? "")} aspectRatio="1/1" description={t("uiSettingsPage.squareImageWorksBest")} />
                      <div><label className="text-sm font-medium mb-1 block">{t("uiSettingsPage.name")}</label><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></div>
                      <div><label className="text-sm font-medium mb-1 block">{t("uiSettingsPage.headline")}</label><Input value={headline} onChange={(e) => setHeadline(e.target.value)} placeholder={t("uiSettingsPage.eGCommunityBuilder")} maxLength={120} /></div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-sm font-medium">{t("uiSettingsPage.bio")}</label>
                          <AIWriterButton
                            type="bio"
                            context={{ name, persona, role, headline, houses: dbTopics.filter(t => selectedTopics.includes(t.id)).map(t => t.name), territories: dbTerritories.filter(t => selectedTerritories.includes(t.id)).map(t => t.name) }}
                            currentText={bio}
                            onAccept={(text) => setBio(text)}
                          />
                        </div>
                        <Textarea value={bio} onChange={(e) => setBio(e.target.value)} placeholder={t("uiSettingsPage.tellUsAboutYourself")} maxLength={1300} className="min-h-[140px]" />
                        <span className="text-xs text-muted-foreground text-right block mt-1">{bio?.length || 0}/1300</span>
                      </div>
                    <Button onClick={handleSaveProfile} disabled={profileSaving} className="w-full">
                        {profileSaving ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Save className="h-4 w-4 mr-1" />} {t("uiSettingsPage.saveProfile")}
                       </Button>
                       {authUser?.id && (
                         <Button variant="ghost" size="sm" asChild className="w-full mt-2">
                           <Link to={`/users/${authUser.id}`}><ExternalLink className="h-4 w-4 mr-1" /> {t("uiSettingsPage.viewMyPublicProfile")}</Link>
                         </Button>
                       )}
                    </div>
                  </Section>

                  <Separator />

                  <Section title={t("uiSettingsPage.socialWebLinks")} icon={<ExternalLink className="h-5 w-5" />}>
                    <SocialLinksEdit
                      data={{ websiteUrl, twitterUrl, linkedinUrl, instagramUrl }}
                      onChange={(key, value) => {
                        if (key === "websiteUrl") setWebsiteUrl(value);
                        else if (key === "twitterUrl") setTwitterUrl(value);
                        else if (key === "linkedinUrl") setLinkedinUrl(value);
                        else if (key === "instagramUrl") setInstagramUrl(value);
                      }}
                    />
                    <p className="text-xs text-muted-foreground mt-2">{t("uiSettingsPage.linksAreSavedWhenYouClick")}</p>
                  </Section>

                  <Separator />

                  <Section title={t("uiSettingsPage.onboardingWizard")} icon={<Compass className="h-5 w-5" />}>
                    <p className="text-sm text-muted-foreground mb-3">{t("uiSettingsPage.reopenTheOnboardingWizardToReview")}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button variant="outline" asChild>
                        <Link to="/onboarding/complet"><Sparkles className="h-4 w-4 mr-1" /> {t("uiSettingsPage.openWizard")}</Link>
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => setEconomyOpen(true)}>
                        {t("uiSettingsPage.reWatchEconomyTour")}
                      </Button>
                      <Button variant="ghost" size="sm" onClick={async () => { await clearAllHints(currentUser.id); window.location.reload(); }}>
                        {t("uiSettingsPage.resetAllPageHints")}
                      </Button>
                    </div>
                  </Section>
                </div>
              )}

              {/* ── Starred Excerpts ── */}

              {/* ── Topics & Territories ── */}
              {activeTab === "houses" && (
                <div className="space-y-6">
                  <Section title={t("uiSettingsPage.topics")} icon={<Hash className="h-5 w-5" />}>
                    {(persona === "CREATIVE" || persona === "HYBRID") && (
                      <p className="text-sm text-muted-foreground mb-3">
                        {persona === "CREATIVE"
                          ? t("uiSettingsPage.topicsAreShownWithCreativeLabels")
                          : t("uiSettingsPage.topicsAreShownWithHybridLabels")}
                      </p>
                    )}
                    <div className="flex items-center gap-2 mb-2">
                      <Button variant="outline" size="sm" onClick={() => setSelectedTopics(dbTopics.map((t) => t.id))}>{t("uiSettingsPage.selectAll")}</Button>
                      <Button variant="ghost" size="sm" onClick={() => setSelectedTopics([])} disabled={selectedTopics.length === 0}>{t("uiSettingsPage.clearAll")}</Button>
                    </div>
                    <div className="flex flex-wrap gap-2 p-3 rounded-lg border border-border bg-card max-h-64 overflow-y-auto">
                      {dbTopics.map((t) => {
                        const universe = defaultUniverseForPersona(persona);
                        const houseDef = HOUSE_DEFINITIONS[(t as any).slug];
                        const icon = houseDef ? getHouseIcon((t as any).slug) : null;
                        const label = houseDef ? getHouseLabel((t as any).slug, universe) : t.name;
                        return (
                          <label key={t.id} className="flex items-center gap-1.5 cursor-pointer">
                            <Checkbox checked={selectedTopics.includes(t.id)} onCheckedChange={() => toggleTopic(t.id)} />
                            {icon && <span className="text-sm">{icon}</span>}
                            <span className="text-sm">{label}</span>
                          </label>
                        );
                      })}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">{selectedTopics.length} selected</p>
                  </Section>

                  <Section title={t("uiSettingsPage.territories")} icon={<MapPin className="h-5 w-5" />}>
                    <div className="flex items-center gap-2 mb-2 flex-wrap">
                      <Button variant="outline" size="sm" onClick={() => setSelectedTerritories(dbTerritories.map((t) => t.id))}>{t("uiSettingsPage.selectAll")}</Button>
                      <Button variant="ghost" size="sm" onClick={() => setSelectedTerritories([])} disabled={selectedTerritories.length === 0}>{t("uiSettingsPage.clearAll")}</Button>
                      <AddTerritoryDialog onCreated={(id) => setSelectedTerritories((prev) => prev.includes(id) ? prev : [...prev, id])} />
                      <Button variant="outline" size="sm" asChild>
                        <Link to="/create/bioregion"><Leaf className="h-3.5 w-3.5 mr-1" /> {t("uiSettingsPage.addBioregion")}</Link>
                      </Button>
                    </div>
                    <div className="flex flex-wrap gap-2 p-3 rounded-lg border border-border bg-card">
                      {dbTerritories.map((t: any) => (
                        <label key={t.id} className="flex items-center gap-1.5 cursor-pointer">
                          <Checkbox checked={selectedTerritories.includes(t.id)} onCheckedChange={() => toggleTerritory(t.id)} />
                          <span className="text-sm">{t.name} <span className="text-muted-foreground text-xs">({(t.level || "").toLowerCase()})</span></span>
                        </label>
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">{selectedTerritories.length} selected</p>
                  </Section>

                  <div className="flex items-center justify-between p-4 rounded-lg border border-border bg-card">
                    <div>
                      <p className="text-sm font-medium">{t("uiSettingsPage.personalizeFeedSuggestions")}</p>
                      <p className="text-xs text-muted-foreground">{t("uiSettingsPage.useYourTopicsTerritoriesToPersonalize")}</p>
                    </div>
                    <Switch checked={usePrefs} onCheckedChange={setUsePrefs} />
                  </div>

                  <p className="text-xs text-muted-foreground italic">{t("uiSettingsPage.theseChoicesInfluenceYourHomeFeed")}</p>
                  <Button onClick={handleSaveProfile}><Save className="h-4 w-4 mr-1" /> {t("uiSettingsPage.saveHousesTerritories")}</Button>
                </div>
              )}

              {/* ── Notifications & Emails ── */}
              {activeTab === "notifications" && (
                <NotificationSettingsPanel />
              )}

              {/* ── Language ── */}
              {activeTab === "language" && (
                <LanguageSettingsTab />
              )}

              {/* ── Services & Availability ── */}




              {/* ── Give-back ── */}
              {activeTab === "giveback" && <GiveBackSettingsSection />}

              {/* ── Referrals ── */}

              {/* ── Privacy & Visibility ── */}
              {activeTab === "privacy" && (
                <div className="space-y-6">
                  <Section title={t("uiSettingsPage.profileVisibility")} icon={<Eye className="h-5 w-5" />}>
                    <div className="space-y-3">
                      <NotifToggle label={t("uiSettingsPage.showMeOnPublicSites")} checked={onPublicSites} onChange={updatePublicSites} />
                      <NotifToggle label={t("uiSettingsPage.showMyXpPubliclyOnMy")} checked={showXp} onChange={(v) => updatePrivacy("showXpPublicly", v, setShowXp)} />
                      <NotifToggle label={t("uiSettingsPage.showMyContributionIndexOnMy")} checked={showCi} onChange={(v) => updatePrivacy("showContributionIndexPublicly", v, setShowCi)} />
                      <NotifToggle label={t("uiSettingsPage.showMyAchievementsOnMyProfile")} checked={showAchievements} onChange={(v) => updatePrivacy("showAchievementsPublicly", v, setShowAchievements)} />
                      <NotifToggle label={t("uiSettingsPage.showServicesIOfferOnMy")} checked={showServices} onChange={(v) => updatePrivacy("showServicesPublicly", v, setShowServices)} />
                    </div>
                  </Section>

                  <Section title={t("uiSettingsPage.socialPrivacy")} icon={<Shield className="h-5 w-5" />}>
                    <div className="space-y-3">
                      <NotifToggle label={t("uiSettingsPage.allowPeopleToFollowMe")} checked={allowFollow} onChange={(v) => updatePrivacy("allowFollows", v, setAllowFollow)} />
                      <NotifToggle label={t("uiSettingsPage.allowCommentsOnMyProfileWall")} checked={allowWallComments} onChange={(v) => updatePrivacy("allowProfileComments", v, setAllowWallComments, "allow_wall_comments")} />
                    </div>
                  </Section>

                  <Section title={t("profileSignals.title")} icon={<Compass className="h-5 w-5" />}>
                    <MyUseCaseSignals />
                  </Section>

                  <Separator />

                  <Section title={t("uiSettingsPage.hiddenProfileActivity")} icon={<EyeOff className="h-5 w-5" />}>
                    <ProfileMaskingSettings />
                  </Section>

                  <Button onClick={() => toast({ title: t("uiSettingsPage.privacySettingsSaved") })}><Save className="h-4 w-4 mr-1" /> {t("uiSettingsPage.savePrivacySettings")}</Button>
                </div>
              )}

              {/* ── Calendar Sync ── */}
              {activeTab === "calendar" && (
                <div className="space-y-8">
                  <CalendarSyncTab />
                  <Separator />
                  <IcsFeedsManager />
                </div>
              )}

              {/* ── Connected Apps ── */}
              {activeTab === "apps" && (
                <StripeConnectSection />
              )}

              {/* ── Activity History ── */}
              {activeTab === "history" && <ActivityHistoryTab />}


              {/* ── Website ── */}
              {activeTab === "website" && (
                <div className="space-y-6">
                  <FeedpointVisibilitySettings ownerType="user" ownerId={currentUser.id} />
                  <SiteCodeManager ownerType="user" ownerId={currentUser.id} />
                </div>
              )}

            </motion.div>
          </div>
        </div>
      </div>
    </FrenchTextOverlay></PageShell>
  );
}

// ── Helper Components ──

function Section({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="font-display text-lg font-semibold flex items-center gap-2 mb-3">
        {icon} {title}
      </h3>
      {children}
    </div>
  );
}

function NotifToggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between py-1.5">
      <span className="text-sm">{label}</span>
      <Switch checked={checked} onCheckedChange={onChange} />
    </div>
  );
}


