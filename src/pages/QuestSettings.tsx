import i18n from "@/i18n/config";
import { METHODOLOGIES_TAB_PATH } from "@/lib/exploreTabs";
import { ResponsiveSettingsNav } from "@/components/ResponsiveSettingsNav";
import { useTranslation } from "react-i18next";
import { useParams, Link, useNavigate, useSearchParams } from "react-router-dom";
import { useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowLeft, Save, Trash2, Puzzle, Calendar,
  ListChecks, MessageCircle, AlertTriangle, Ban, Loader2,
  Plus, Pencil, X, Lightbulb, Globe, Link2, Info,
  PieChart, FileText, LogOut, Snowflake, Hash, MapPin, Building2, KeyRound, Users,
} from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { ImageUpload } from "@/components/ImageUpload";
import { AIWriterButton } from "@/components/AIWriterButton";
import { TerritoryCreateWizard } from "@/components/territory/TerritoryCreateWizard";
import { useTopics, useTerritories } from "@/hooks/useSupabaseData";
import { useQuestParticipants } from "@/hooks/useEntityQueries";
import { useQuestCompletionRewards } from "@/hooks/useQuestCompletionRewards";
import { CloseQuestDialog } from "@/components/quest/CloseQuestDialog";
import { QuestStatus, QuestNature as QuestNatureEnum } from "@/types/enums";
import {
  QUEST_NATURE_LABELS,
  QUEST_NATURE_DESCRIPTIONS,
  QUEST_NATURE_ICONS,
} from "@/lib/questTypes";
import { CurrencyIcon } from "@/components/CurrencyIcon";
import { QuestNeedsManager } from "@/components/quest/QuestNeedsManager";
import { CreateCampaignDialog } from "@/components/quest/CreateCampaignDialog";
import { QuestAffiliationsTab } from "@/components/quest/QuestAffiliationsTab";
import { WebVisibilityEditor } from "@/components/website/WebVisibilityEditor";
import { ContractTab } from "@/components/ocu/ContractTab";
import { ExitProtocolSettings } from "@/components/ocu/ExitProtocolSettings";
import { OCUUpgradePrompt } from "@/components/ocu/OCUUpgradePrompt";
import { useCoinsRate } from "@/hooks/useCoinsRate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Slider } from "@/components/ui/slider";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import { PageShell } from "@/components/PageShell";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isAdmin as checkIsGlobalAdmin } from "@/lib/admin";
import { useMyQuestAccess } from "@/components/quest/questAccess";
import { QuestAccessSettings } from "@/components/quest/QuestAccessSettings";
import { QuestRegisterSettings } from "@/components/quest/QuestRegisterSettings";

const ALL_TABS = [
  { key: "general", get label() { return i18n.t("uiQuestSettings.general"); }, icon: Pencil },
  { key: "affiliations", get label() { return i18n.t("uiQuestSettings.affiliations"); }, icon: Link2 },
  { key: "contributions", get label() { return i18n.t("uiQuestSettings.contributions"); }, icon: PieChart },
  { key: "fundraising", get label() { return i18n.t("uiQuestSettings.fundraising"); }, icon: PieChart },
  { key: "contract", get label() { return i18n.t("uiQuestSettings.contract"); }, icon: FileText },
  { key: "exit", get label() { return i18n.t("uiQuestSettings.exitProtocol"); }, icon: LogOut },
  { key: "needs", get label() { return i18n.t("uiQuestSettings.needs"); }, icon: Lightbulb },
  { key: "features", get label() { return i18n.t("uiQuestSettings.features"); }, icon: Puzzle },
  { key: "access", get label() { return i18n.t("uiQuestSettings.access"); }, icon: KeyRound },
  { key: "register", get label() { return i18n.t("questRegister.tab"); }, icon: Users },
  { key: "web", get label() { return i18n.t("uiQuestSettings.webVisibility"); }, icon: Globe },
  { key: "danger", get label() { return i18n.t("uiQuestSettings.dangerZone"); }, icon: AlertTriangle },
];

export default function QuestSettings() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const currentUser = useCurrentUser();
  const navigate = useNavigate();

  const { data: quest, isLoading } = useQuery({
    queryKey: ["quest-settings", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("quests")
        .select("*")
        .eq("id", id!)
        .single();
      if (error) throw error;
      return data;
    },
    enabled: !!id,
  });
  const { data: myAccess, isLoading: accessLoading } = useMyQuestAccess(id, currentUser.id);

  if (isLoading || accessLoading) return <PageShell><Loader2 className="h-6 w-6 animate-spin mx-auto mt-16" /></PageShell>;
  if (!quest) return <PageShell><p>{t("uiQuestSettings.questNotFound")}</p></PageShell>;

  const isOwner = currentUser.id === quest.created_by_user_id;
  const isGlobalAdmin = checkIsGlobalAdmin(currentUser.email);

  // Admins de la quête : créateur, co-admins, admins de sa guilde et des entités co-hôtes (règle de la base).
  if (!isOwner && !isGlobalAdmin && !myAccess?.is_admin) {
    return <PageShell><p>{t("uiQuestSettings.youMustBeTheOwnerOf")}</p></PageShell>;
  }

  return <QuestSettingsInner questId={quest.id} quest={quest} />;
}




function QuestSettingsInner({ questId, quest }: { questId: string; quest: any }) {
  const { t } = useTranslation();
  const currentUser = useCurrentUser();
  const { toast } = useToast();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const { rate: coinsRate } = useCoinsRate();

  const activeTab = searchParams.get("tab") || "general";
  const setActiveTab = (tab: string) => setSearchParams({ tab });

  const isCancelled = quest.status === "CANCELLED";
  const questNature = (quest as any).quest_nature;
  const isIdeaOrAchievement = questNature === "IDEA" || questNature === "ACHIEVEMENT";
  const ocuEnabled = (quest as any).ocu_enabled ?? false;

  // Filter tabs based on quest nature
  const visibleTabs = ALL_TABS.filter((tab) => {
    if (isIdeaOrAchievement && ["contributions", "contract", "exit"].includes(tab.key)) {
      return false;
    }
    return true;
  });

  // ── Fundraising global settings ──
  const [fundingType, setFundingType] = useState<"CREDITS" | "FIAT">((quest as any).funding_type || "CREDITS");
  const [fundingGoal, setFundingGoal] = useState(String((quest as any).funding_goal_credits ?? ""));
  const [creditBudget, setCreditBudget] = useState(String((quest as any).credit_budget ?? 0));
  const [creditReward, setCreditReward] = useState(String(quest.credit_reward ?? 0));
  const [allowFundraising, setAllowFundraising] = useState((quest as any).allow_fundraising ?? false);

  // ── Contributions tab: Add funds dialogs ──
  const [addCoinsOpen, setAddCoinsOpen] = useState(false);
  const [addCtgOpen, setAddCtgOpen] = useState(false);
  const [addCoinsAmount, setAddCoinsAmount] = useState("");
  const [addCtgAmount, setAddCtgAmount] = useState("");
  const [addingSaving, setAddingSaving] = useState(false);

  // ── General tab state ──
  const { data: allTopicsList } = useTopics();
  const { data: allTerritoriesList } = useTerritories();
  const { data: participants } = useQuestParticipants(questId);
  const distributeCompletionRewards = useQuestCompletionRewards();
  const [closeOpen, setCloseOpen] = useState(false);

  const [editTitle, setEditTitle] = useState(quest.title || "");
  const [editDesc, setEditDesc] = useState(quest.description || "");
  const [editWebsiteUrl, setEditWebsiteUrl] = useState((quest as any).website_url || "");
  const [editStatus, setEditStatus] = useState<QuestStatus>((quest.status as QuestStatus) || QuestStatus.OPEN);
  const [editCoverImageUrl, setEditCoverImageUrl] = useState<string | undefined>(quest.cover_image_url ?? undefined);
  const [editCoverFocalY, setEditCoverFocalY] = useState((quest as any).cover_focal_y ?? 50);
  const [editQuestNature, setEditQuestNature] = useState((quest as any).quest_nature || "PROJECT");
  const [editPriceFiat, setEditPriceFiat] = useState(String(quest.price_fiat ?? 0));
  const [showTerritoryWizard, setShowTerritoryWizard] = useState(false);

  // Topics & territories from quest
  const { data: questTopics } = useQuery({
    queryKey: ["quest-topics-edit", questId],
    queryFn: async () => {
      const { data } = await supabase.from("quest_topics").select("topic_id").eq("quest_id", questId);
      return (data ?? []).map((r: any) => r.topic_id as string);
    },
  });
  const { data: questTerritories } = useQuery({
    queryKey: ["quest-territories-edit", questId],
    queryFn: async () => {
      const { data } = await supabase.from("quest_territories").select("territory_id").eq("quest_id", questId);
      return (data ?? []).map((r: any) => r.territory_id as string);
    },
  });
  const [editTopics, setEditTopics] = useState<string[]>([]);
  const [topicFilter, setTopicFilter] = useState<"all" | "topics" | "houses">("all");
  const [editTerritories, setEditTerritories] = useState<string[]>([]);
  const [territoryFilter, setTerritoryFilter] = useState<"all" | "location" | "bioregion">("all");
  const [topicsInitialized, setTopicsInitialized] = useState(false);
  const [territoriesInitialized, setTerritoriesInitialized] = useState(false);

  // Sync from fetched data once
  if (questTopics && !topicsInitialized) {
    setEditTopics(questTopics);
    setTopicsInitialized(true);
  }
  if (questTerritories && !territoriesInitialized) {
    setEditTerritories(questTerritories);
    setTerritoriesInitialized(true);
  }

  const saveGeneral = async () => {
    const fiat = Number(editPriceFiat) || 0;
    const credits = Number(creditReward) || 0;
    const monType = fiat > 0 ? "PAID" : credits > 0 ? "MIXED" : "FREE";
    const isDraft = editStatus === QuestStatus.DRAFT;
    const previousStatus = quest.status;
    const isBecomingCompleted = editStatus === QuestStatus.COMPLETED && previousStatus !== QuestStatus.COMPLETED;
    const isBecomingCancelled = editStatus === QuestStatus.CANCELLED && previousStatus !== QuestStatus.CANCELLED;

    await supabase.from("quests").update({
      title: editTitle.trim() || quest.title,
      description: editDesc.trim() || null,
      website_url: editWebsiteUrl.trim() || null,
      status: editStatus as any,
      is_draft: isDraft,
      cover_image_url: editCoverImageUrl || null,
      cover_focal_y: editCoverFocalY,
      credit_reward: credits,
      price_fiat: fiat,
      monetization_type: monType as any,
      credit_budget: Number(creditBudget) || 0,
      allow_fundraising: allowFundraising,
      funding_goal_credits: fundingGoal ? Number(fundingGoal) : null,
      quest_nature: editQuestNature,
      funding_type: fundingType,
    } as any).eq("id", questId);

    // Update topics
    await supabase.from("quest_topics").delete().eq("quest_id", questId);
    if (editTopics.length > 0) {
      await supabase.from("quest_topics").insert(editTopics.map((topic_id) => ({ quest_id: questId, topic_id })));
    }
    // Update territories
    await supabase.from("quest_territories").delete().eq("quest_id", questId);
    if (editTerritories.length > 0) {
      await supabase.from("quest_territories" as any).insert(editTerritories.map((territory_id) => ({ quest_id: questId, territory_id })));
    }

    // Quest Completion: award XP & credits (même règle que « Clôturer la quête »)
    if (isBecomingCompleted) await distributeCompletionRewards(quest as any, (participants || []) as any, currentUser.id);

    if (isBecomingCancelled && (quest as any).funding_type === "CREDITS" && (quest as any).escrow_credits > 0) {
      const { error: refundError } = await supabase.rpc("refund_quest_funding" as any, { _quest_id: questId });
      if (refundError) {
        toast({ title: t("uiQuestSettings.refundFailed"), description: refundError.message, variant: "destructive" });
      } else {
        toast({ title: t("uiQuestSettings.creditsRefunded") });
      }
    }

    qc.invalidateQueries({ queryKey: ["quest", questId] });
    qc.invalidateQueries({ queryKey: ["quest-settings", questId] });
    qc.invalidateQueries({ queryKey: ["quest-topics-edit", questId] });
    qc.invalidateQueries({ queryKey: ["quest-territories-edit", questId] });
    toast({ title: t("uiQuestSettings.questUpdated") });
  };


  const ocuConfig = typeof (quest as any).features_config === "object" && (quest as any).features_config?.ocu
    ? (quest as any).features_config.ocu
    : {};
  const [fmvRate, setFmvRate] = useState(String(ocuConfig.fmv_rate ?? ""));
  const [reviewQuorum, setReviewQuorum] = useState(String(ocuConfig.review_quorum ?? 1));
  const [abandonmentDays, setAbandonmentDays] = useState(String(ocuConfig.abandonment_threshold_days ?? 60));

  // ── Campaigns CRUD ──
  const { data: campaigns = [], isLoading: campaignsLoading } = useQuery({
    queryKey: ["quest-campaigns", questId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("quest_campaigns" as any)
        .select("*")
        .eq("quest_id", questId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  // ── User balances ──
  const { data: userProfile } = useQuery({
    queryKey: ["profile-balances", currentUser.id],
    queryFn: async () => {
      const { data } = await supabase
        .from("profiles")
        .select("coins_balance, ctg_balance")
        .eq("user_id", currentUser.id)
        .single();
      return data;
    },
  });

  // ── Guild for exit protocol ──
  const { data: questGuild } = useQuery({
    queryKey: ["quest-guild", questId],
    queryFn: async () => {
      const { data } = await supabase
        .from("guild_quests" as any)
        .select("guild_id, guilds(*)")
        .eq("quest_id", questId)
        .limit(1)
        .maybeSingle();
      return data as any;
    },
    enabled: activeTab === "exit" && ocuEnabled,
  });

  // ── Campaign dialog state ──
  const [campaignDialogOpen, setCampaignDialogOpen] = useState(false);
  const [campaignDialogCurrency, setCampaignDialogCurrency] = useState<"coins" | "ctg">("coins");
  const [editingCampaign, setEditingCampaign] = useState<any>(null);

  const openNewCampaign = (currency: "coins" | "ctg") => {
    setCampaignDialogCurrency(currency);
    setEditingCampaign(null);
    setCampaignDialogOpen(true);
  };
  const openEditCampaign = (campaign: any) => {
    setCampaignDialogCurrency(campaign.campaign_currency || "coins");
    setEditingCampaign(campaign);
    setCampaignDialogOpen(true);
  };
  const deleteCampaign = async (id: string) => {
    if (!confirm(t("uiQuestSettings.deleteThisCampaign"))) return;
    await supabase.from("quest_campaigns" as any).delete().eq("id", id);
    qc.invalidateQueries({ queryKey: ["quest-campaigns", questId] });
    toast({ title: t("uiQuestSettings.campaignDeleted") });
  };
  const cancelCampaign = async (id: string) => {
    if (!confirm(t("uiQuestSettings.cancelThisCampaign"))) return;
    await supabase.from("quest_campaigns" as any).update({ status: "CANCELLED" }).eq("id", id);
    qc.invalidateQueries({ queryKey: ["quest-campaigns", questId] });
    toast({ title: t("uiQuestSettings.campaignCancelled") });
  };
  const dispatchCampaign = async (campaign: any) => {
    if (!confirm(t("uiQuestSettings.dispatchFundsFromThisCampaign"))) return;
    await supabase.from("quest_campaigns" as any).update({
      dispatched_at: new Date().toISOString(),
      dispatched_by: currentUser.id,
      status: "COMPLETED",
    }).eq("id", campaign.id);
    qc.invalidateQueries({ queryKey: ["quest-campaigns", questId] });
    toast({ title: t("uiQuestSettings.campaignDispatched") });
  };

  const [saving, setSaving] = useState(false);

  // ── Features config state ──
  const defaultFeatures = { rituals: true, subtasks: true, discussion: true };
  const parsedFeatures = typeof (quest as any).features_config === "object" && (quest as any).features_config
    ? { ...defaultFeatures, ...(quest as any).features_config }
    : defaultFeatures;
  const [featuresConfig, setFeaturesConfig] = useState(parsedFeatures);

  const toggleFeature = (key: string) => setFeaturesConfig((prev: any) => ({ ...prev, [key]: !prev[key] }));

  const saveFundraising = async () => {
    await supabase.from("quests").update({
      funding_type: fundingType,
      funding_goal_credits: fundingGoal ? Number(fundingGoal) : null,
      credit_budget: Number(creditBudget) || 0,
      credit_reward: Number(creditReward) || 0,
      allow_fundraising: allowFundraising,
    } as any).eq("id", questId);
    qc.invalidateQueries({ queryKey: ["quest", questId] });
    qc.invalidateQueries({ queryKey: ["quest-settings", questId] });
    toast({ title: t("uiQuestSettings.fundraisingSettingsSaved") });
  };

  const saveFeatures = async () => {
    await supabase.from("quests").update({ features_config: featuresConfig } as any).eq("id", questId);
    qc.invalidateQueries({ queryKey: ["quest", questId] });
    qc.invalidateQueries({ queryKey: ["quest-settings", questId] });
    toast({ title: t("uiQuestSettings.featuresSaved") });
  };

  const toggleOCU = async (checked: boolean) => {
    await supabase.from("quests").update({ ocu_enabled: checked } as any).eq("id", questId);
    qc.invalidateQueries({ queryKey: ["quest", questId] });
    qc.invalidateQueries({ queryKey: ["quest-settings", questId] });
    toast({ title: checked ? t("uiQuestSettings.ocuModeEnabled") : t("uiQuestSettings.ocuModeDisabled") });
  };

  const saveOCUSettings = async () => {
    const currentConfig = typeof (quest as any).features_config === "object"
      ? (quest as any).features_config
      : {};
    const newConfig = {
      ...currentConfig,
      ocu: {
        ...(currentConfig.ocu ?? {}),
        fmv_rate: fmvRate ? Number(fmvRate) : null,
        review_quorum: Number(reviewQuorum),
        abandonment_threshold_days: Number(abandonmentDays),
      },
    };
    await supabase.from("quests").update({ features_config: newConfig } as any).eq("id", questId);
    qc.invalidateQueries({ queryKey: ["quest", questId] });
    qc.invalidateQueries({ queryKey: ["quest-settings", questId] });
    toast({ title: t("uiQuestSettings.ocuSettingsSaved") });
  };

  const addFundsToPool = async (currency: "coins" | "ctg") => {
    setAddingSaving(true);
    const amount = Number(currency === "coins" ? addCoinsAmount : addCtgAmount);
    if (!amount || amount <= 0) {
      toast({ title: t("uiQuestSettings.enterAValidAmount"), variant: "destructive" });
      setAddingSaving(false);
      return;
    }

    const balanceField = currency === "coins" ? "coins_balance" : "ctg_balance";
    const currentBalance = (userProfile as any)?.[balanceField] ?? 0;
    if (amount > currentBalance) {
      toast({ title: `Insufficient ${currency === "coins" ? "Coins" : "$CTG"} balance`, variant: "destructive" });
      setAddingSaving(false);
      return;
    }

    const budgetField = currency === "coins" ? "coins_budget" : "ctg_budget";
    const escrowField = currency === "coins" ? "coins_escrow" : "ctg_escrow";
    const escrowStatusField = currency === "coins" ? "coins_escrow_status" : "ctg_escrow_status";
    const currentBudget = Number((quest as any)[budgetField] ?? 0);
    const currentEscrow = Number((quest as any)[escrowField] ?? 0);

    // Update quest pools
    const questUpdate: any = {
      [budgetField]: currentBudget + amount,
      [escrowField]: currentEscrow + amount,
      [escrowStatusField]: "active",
    };
    if (currency === "ctg") {
      questUpdate.ctg_escrow_frozen_at = new Date().toISOString();
    }

    // Deduct from user
    await supabase.from("profiles").update({
      [balanceField]: currentBalance - amount,
    } as any).eq("user_id", currentUser.id);

    // Log transaction
    const txTable = currency === "coins" ? "coin_transactions" : "ctg_transactions";
    await supabase.from(txTable as any).insert({
      user_id: currentUser.id,
      amount: -amount,
      type: "QUEST_BUDGET_ALLOCATED",
      quest_id: questId,
      ...(currency === "ctg" ? { related_entity_id: questId, related_entity_type: "quest" } : {}),
    });

    // Funding contribution record
    await supabase.from("quest_funding_contributions" as any).insert({
      quest_id: questId,
      funder_user_id: currentUser.id,
      currency,
      amount,
    });

    // Update quest
    await supabase.from("quests").update(questUpdate as any).eq("id", questId);

    qc.invalidateQueries({ queryKey: ["quest", questId] });
    qc.invalidateQueries({ queryKey: ["quest-settings", questId] });
    qc.invalidateQueries({ queryKey: ["profile-balances"] });
    toast({ title: `${currency === "coins" ? "Coins" : "$CTG"} added to quest pool` });
    setAddingSaving(false);
    if (currency === "coins") { setAddCoinsOpen(false); setAddCoinsAmount(""); }
    else { setAddCtgOpen(false); setAddCtgAmount(""); }
  };

  const statusColor = (s: string) => {
    if (s === "ACTIVE") return "bg-green-500/10 text-green-700 border-green-500/30";
    if (s === "COMPLETED") return "bg-blue-500/10 text-blue-700 border-blue-500/30";
    if (s === "CANCELLED") return "bg-orange-500/10 text-orange-700 border-orange-500/30";
    return "bg-muted text-muted-foreground";
  };

  const coinsEscrow = Number((quest as any).coins_escrow ?? 0);
  const ctgEscrow = Number((quest as any).ctg_escrow ?? 0);
  const envelopeTotal = Number((quest as any).envelope_total ?? 0);

  const currentTab = visibleTabs.find((tab) => tab.key === activeTab);
  return (
    <PageShell>
      <Button variant="ghost" size="sm" asChild className="mb-4">
        <Link to={`/quests/${questId}`}><ArrowLeft className="h-4 w-4 mr-1" /> {t("uiQuestSettings.backToQuest")}</Link>
      </Button>

      <div className="max-w-5xl mx-auto">
        <div className="flex items-center gap-3 mb-6">
          <div>
            <h1 className="font-display text-2xl font-bold">{t("uiQuestSettings.questSettings")}</h1>
            <p className="text-sm text-muted-foreground">{quest.title}</p>
          </div>
          {isCancelled && (
            <Badge variant="outline" className="ml-auto text-destructive border-destructive/30">{t("uiQuestSettings.cancelled")}</Badge>
          )}
        </div>

        <div className="flex flex-col md:flex-row gap-6">
          {/* Sidebar */}
          <ResponsiveSettingsNav className="md:w-52 shrink-0" listClassName="space-y-1" current={currentTab?.label} icon={currentTab?.icon}>
            {visibleTabs.map((tab) => (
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
                {tab.label}
              </button>
            ))}
          </ResponsiveSettingsNav>

          {/* Content */}
          <div className="flex-1 min-w-0">
            <motion.div key={activeTab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>

              {/* ── General ── */}
              {activeTab === "general" && (
                <div className="space-y-5 max-w-lg">
                  <div><label className="text-sm font-medium mb-1 block">{t("uiQuestSettings.title")}</label><Input value={editTitle} onChange={e => setEditTitle(e.target.value)} maxLength={120} /></div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-sm font-medium">{t("uiQuestSettings.description")}</label>
                      <AIWriterButton
                        type="quest_story" label={t("aiProposals.proposePresentation")}
                        context={{ title: editTitle, status: editStatus, creditReward, creditBudget }}
                        currentText={editDesc}
                        onAccept={(text) => setEditDesc(text)}
                      />
                    </div>
                    <Textarea value={editDesc} onChange={e => setEditDesc(e.target.value)} maxLength={2000} className="resize-none min-h-[120px]" />
                  </div>
                  <div>
                    <label className="text-sm font-medium mb-1 flex items-center gap-1.5"><Globe className="h-3.5 w-3.5" /> {t("uiQuestSettings.linkWebsiteUrl")}</label>
                    <Input value={editWebsiteUrl} onChange={e => setEditWebsiteUrl(e.target.value)} placeholder="https://…" type="url" />
                    <p className="text-xs text-muted-foreground mt-1">{t("uiQuestSettings.optionalLinkDisplayedOnTheQuest")}</p>
                  </div>
                  <ImageUpload label={t("uiQuestSettings.coverImage")} currentImageUrl={editCoverImageUrl} onChange={setEditCoverImageUrl} onFocalPointChange={setEditCoverFocalY} focalPoint={editCoverFocalY} aspectRatio="16/9" />
                  <div><label className="text-sm font-medium mb-1 block">{t("uiQuestSettings.status")}</label>
                    <Select value={editStatus} onValueChange={v => {
                      // Terminer une quête passe par « Clôturer la quête » : un choix pour ses sous-tâches pas faites.
                      if (v === QuestStatus.COMPLETED && quest.status !== QuestStatus.COMPLETED) { setCloseOpen(true); return; }
                      setEditStatus(v as QuestStatus);
                    }}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value={QuestStatus.DRAFT}>{t("uiQuestSettings.draft")}</SelectItem>
                        <SelectItem value={QuestStatus.OPEN}>{t("uiQuestSettings.open")}</SelectItem>
                        <SelectItem value={QuestStatus.OPEN_FOR_PROPOSALS}>{t("uiQuestSettings.openForProposals")}</SelectItem>
                        <SelectItem value={QuestStatus.ACTIVE}>{t("uiQuestSettings.active")}</SelectItem>
                        <SelectItem value={QuestStatus.COMPLETED}>{t("uiQuestSettings.completed")}</SelectItem>
                        <SelectItem value={QuestStatus.CANCELLED}>{t("uiQuestSettings.cancelled")}</SelectItem>
                      </SelectContent>
                    </Select>
                    <CloseQuestDialog quest={quest as any} open={closeOpen} onOpenChange={setCloseOpen}
                      onClosed={() => setEditStatus(QuestStatus.COMPLETED)} />
                  </div>
                  <div><label className="text-sm font-medium mb-1 block">{t("uiQuestSettings.questNature")}</label>
                    <Select value={editQuestNature} onValueChange={setEditQuestNature}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {(Object.values(QuestNatureEnum) as QuestNatureEnum[]).map(n => (
                          <SelectItem key={n} value={n}>{QUEST_NATURE_ICONS[n]} {t(`questNature.${n}`, { defaultValue: QUEST_NATURE_LABELS[n] })}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {editQuestNature in QUEST_NATURE_DESCRIPTIONS && (
                      <p className="text-xs text-muted-foreground mt-1">
                        {t(`questNatureHelp.${editQuestNature}`, { defaultValue: QUEST_NATURE_DESCRIPTIONS[editQuestNature as QuestNatureEnum] })}
                      </p>
                    )}
                    {editQuestNature === QuestNatureEnum.METHODOLOGY && (
                      <p className="mt-2 rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
                        {t("questNatureHelp.methodologyHint")}{" "}
                        <Link to={METHODOLOGIES_TAB_PATH} className="underline font-medium text-foreground">{t("questNatureHelp.methodologyLink")}</Link>
                      </p>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div><label className="text-sm font-medium mb-1 block">{t("uiQuestSettings.fiatPriceCents")}</label><Input type="number" value={editPriceFiat} onChange={e => setEditPriceFiat(e.target.value)} min={0} /></div>
                  </div>
                  <div>
                    <label className="text-sm font-medium flex items-center gap-1.5 mb-1">
                      <Hash className="h-3.5 w-3.5" /> {t("uiQuestSettings.topics")}
                    </label>
                     <div className="flex items-center gap-2 mb-2">
                      <Button variant="outline" size="sm" type="button" className="h-6 text-xs" onClick={() => setEditTopics((allTopicsList ?? []).map((t: any) => t.id))}>{t("uiQuestSettings.selectAll")}</Button>
                      <Button variant="ghost" size="sm" type="button" className="h-6 text-xs" onClick={() => setEditTopics([])} disabled={editTopics.length === 0}>{t("uiQuestSettings.clearAll")}</Button>
                      <span className="mx-1 text-muted-foreground text-xs">|</span>
                      {(["all", "topics", "houses"] as const).map(f => (
                        <Button
                          key={f}
                          variant={topicFilter === f ? "default" : "outline"}
                          size="sm"
                          type="button"
                          className="h-6 text-xs"
                          onClick={() => setTopicFilter(f)}
                        >
                          {f === "all" ? t("uiQuestSettings.all") : f === "topics" ? t("uiQuestSettings.topics") : t("uiQuestSettings.houses")}
                        </Button>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
                      {(allTopicsList ?? []).filter((t: any) => {
                        if (topicFilter === "houses") return t.name?.startsWith("House of");
                        if (topicFilter === "topics") return !t.name?.startsWith("House of");
                        return true;
                      }).map((t: any) => (
                        <Badge
                          key={t.id}
                          variant={editTopics.includes(t.id) ? "default" : "outline"}
                          className="cursor-pointer text-xs"
                          onClick={() => setEditTopics(prev => prev.includes(t.id) ? prev.filter(x => x !== t.id) : [...prev, t.id])}
                        >
                          {t.name}
                        </Badge>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-sm font-medium flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5" /> {t("uiQuestSettings.territories")}
                      </label>
                      <Button size="sm" variant="outline" type="button" onClick={() => setShowTerritoryWizard(true)}>
                        <MapPin className="h-3.5 w-3.5 mr-1" /> {t("uiQuestSettings.createNewTerritory")}
                      </Button>
                    </div>
                    <div className="flex items-center gap-2 mb-2">
                      <Button variant="outline" size="sm" type="button" className="h-6 text-xs" onClick={() => setEditTerritories((allTerritoriesList ?? []).map((t: any) => t.id))}>{t("uiQuestSettings.selectAll")}</Button>
                      <Button variant="ghost" size="sm" type="button" className="h-6 text-xs" onClick={() => setEditTerritories([])} disabled={editTerritories.length === 0}>{t("uiQuestSettings.clearAll")}</Button>
                      <span className="mx-1 text-muted-foreground text-xs">|</span>
                      {(["all", "location", "bioregion"] as const).map(f => (
                        <Button
                          key={f}
                          variant={(territoryFilter ?? "all") === f ? "default" : "outline"}
                          size="sm"
                          type="button"
                          className="h-6 text-xs"
                          onClick={() => setTerritoryFilter(f)}
                        >
                          {f === "all" ? t("uiQuestSettings.all") : f === "location" ? t("uiQuestSettings.locations") : t("uiQuestSettings.bioregions")}
                        </Button>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
                      {(allTerritoriesList ?? []).filter((t: any) => {
                        if ((territoryFilter ?? "all") === "bioregion") return t.level === "BIOREGION";
                        if ((territoryFilter ?? "all") === "location") return t.level !== "BIOREGION";
                        return true;
                      }).map((t: any) => (
                        <Badge
                          key={t.id}
                          variant={editTerritories.includes(t.id) ? "default" : "outline"}
                          className="cursor-pointer text-xs"
                          onClick={() => setEditTerritories(prev => prev.includes(t.id) ? prev.filter(x => x !== t.id) : [...prev, t.id])}
                        >
                          {t.name}
                        </Badge>
                      ))}
                    </div>
                    {showTerritoryWizard && (
                      <TerritoryCreateWizard
                        open={showTerritoryWizard}
                        onClose={() => {
                          setShowTerritoryWizard(false);
                          qc.invalidateQueries({ queryKey: ["territories"] });
                        }}
                      />
                    )}
                  </div>
                  <Button onClick={saveGeneral} className="w-full">{t("uiQuestSettings.saveChanges")}</Button>
                </div>
              )}


              {activeTab === "affiliations" && (
                <QuestAffiliationsTab questId={questId} quest={quest} />
              )}

              {/* ── Contributions (NEW) ── */}
              {activeTab === "contributions" && (
                <div className="space-y-5 max-w-lg">
                  {/* Section 1: Resource Pools */}
                  <div className="rounded-xl border border-border bg-card p-5 space-y-4">
                    <h3 className="font-display font-semibold flex items-center gap-2">
                      <PieChart className="h-4 w-4 text-primary" /> {t("uiQuestSettings.resourcePools")}
                    </h3>

                    <div className="grid gap-3 sm:grid-cols-2">
                      {/* Coins pool */}
                      <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-2">
                        <div className="flex items-center gap-2">
                          <span className="text-lg">🟩</span>
                          <span className="text-sm font-semibold">{t("uiQuestSettings.coinsPool")}</span>
                        </div>
                        <p className="text-2xl font-bold">{coinsEscrow.toLocaleString()}</p>
                        <p className="text-xs text-muted-foreground">
                          ≈ €{(coinsEscrow * coinsRate).toFixed(2)} {t("uiQuestSettings.inEscrow")}
                        </p>
                        <Button size="sm" variant="outline" className="w-full" onClick={() => setAddCoinsOpen(true)}>
                          <Plus className="h-3.5 w-3.5 mr-1" /> {t("uiQuestSettings.addCoins")}
                        </Button>
                      </div>

                      {/* CTG pool */}
                      <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-2">
                        <div className="flex items-center gap-2">
                          <span className="text-lg">🌱</span>
                          <span className="text-sm font-semibold">{t("uiQuestSettings.ctgPool")}</span>
                        </div>
                        <p className="text-2xl font-bold">{ctgEscrow.toLocaleString()}</p>
                        <p className="text-xs text-muted-foreground flex items-center gap-1">
                          <Snowflake className="h-3 w-3" /> {t("uiQuestSettings.demurrageFrozenInEscrow")}
                        </p>
                        <Button size="sm" variant="outline" className="w-full" onClick={() => setAddCtgOpen(true)}>
                          <Plus className="h-3.5 w-3.5 mr-1" /> {t("uiQuestSettings.addCtg")}
                        </Button>
                      </div>
                    </div>

                    <p className="text-xs text-muted-foreground">
                      {t("uiQuestSettings.toRaiseFundsFromOthersUse")} <button onClick={() => setActiveTab("fundraising")} className="underline text-primary">{t("uiQuestSettings.fundraisingTab")}</button>.
                    </p>
                  </div>

                  {/* Section 2: OCU Module toggle */}
                  <div className="rounded-xl border border-border bg-card p-5 space-y-4">
                    <h3 className="font-display font-semibold flex items-center gap-2">
                      <Puzzle className="h-4 w-4 text-primary" /> {t("uiQuestSettings.openContributiveUnitOcu")}
                    </h3>

                    <div className="flex items-center gap-3">
                      <Switch
                        id="ocu-toggle-contributions"
                        checked={ocuEnabled}
                        onCheckedChange={toggleOCU}
                      />
                      <label htmlFor="ocu-toggle-contributions" className="text-sm font-medium">
                        {t("uiQuestSettings.enableOcuMode")}
                      </label>
                    </div>

                    {!ocuEnabled && (
                      <p className="text-sm text-muted-foreground">
                        {t("uiQuestSettings.enableOcuToTrackContributionsCalculate")}
                      </p>
                    )}

                    {ocuEnabled && (
                      <div className="space-y-4 pt-2">
                        <div className="rounded-lg bg-primary/5 border border-primary/20 p-3 flex gap-2">
                          <Info className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                          <p className="text-sm text-foreground">
                            {t("uiQuestSettings.ocuActiveContributorsWillLogWork")}
                          </p>
                        </div>

                        <div>
                          <label className="text-sm font-medium mb-1 block">{t("uiQuestSettings.halfDayRateOverrideHalfDay")}</label>
                          <Input
                            type="number"
                            value={fmvRate}
                            onChange={(e) => setFmvRate(e.target.value)}
                            placeholder={t("uiQuestSettings.inheritsGuildDefault")}
                            className="max-w-xs"
                            min={0}
                            step={10}
                          />
                          <p className="text-xs text-muted-foreground mt-1">
                            {t("uiQuestSettings.overrideTheFmvRateForThis")}
                          </p>
                        </div>

                        <div>
                          <label className="text-sm font-medium mb-1 block">{t("uiQuestSettings.reviewQuorum")}</label>
                          <Select value={reviewQuorum} onValueChange={setReviewQuorum}>
                            <SelectTrigger className="max-w-xs"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="1">{t("uiQuestSettings.singleApproval")}</SelectItem>
                              <SelectItem value="2">{t("uiQuestSettings.2Peers")}</SelectItem>
                              <SelectItem value="3">{t("uiQuestSettings.3Peers")}</SelectItem>
                            </SelectContent>
                          </Select>
                          <p className="text-xs text-muted-foreground mt-1">
                            {t("uiQuestSettings.peerApprovalsNeededToVerifyA")}
                          </p>
                        </div>

                        <div>
                          <label className="text-sm font-medium mb-1 block">{t("uiQuestSettings.abandonmentThresholdDays")}</label>
                          <Input
                            type="number"
                            value={abandonmentDays}
                            onChange={(e) => setAbandonmentDays(e.target.value)}
                            className="max-w-xs"
                            min={7}
                          />
                          <p className="text-xs text-muted-foreground mt-1">
                            {t("uiQuestSettings.autoFlagContributorsWithNoApproved")}
                          </p>
                        </div>

                        <p className="text-xs text-muted-foreground border-t border-border pt-3">
                          {t("uiQuestSettings.contributorsMustHaveTheirLogEntries")}
                        </p>

                        <Button size="sm" onClick={saveOCUSettings}>
                          <Save className="h-4 w-4 mr-1" /> {t("uiQuestSettings.saveOcuSettings")}
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* Section 3: Envelope (OCU only) */}
                  {ocuEnabled && (
                    <div className="rounded-xl border border-border bg-card p-5 space-y-4">
                      <h3 className="font-display font-semibold flex items-center gap-2">
                        <CurrencyIcon currency="coins" className="h-4 w-4" /> {t("uiQuestSettings.ocuEnvelope")}
                      </h3>

                      <div className="rounded-lg bg-muted/50 p-3 space-y-1 text-sm">
                        <p><strong>{t("uiQuestSettings.distributableEnvelope")}</strong> {envelopeTotal.toLocaleString()} {t("uiQuestSettings.coins")}</p>
                        <p className="text-xs text-muted-foreground">
                          {t("uiQuestSettings.totalCoinsPoolMinusExternalSpending")}
                        </p>
                      </div>

                      {(quest as any).pie_frozen_at ? (
                        <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 p-3 text-sm">
                          <p className="font-medium text-amber-700 dark:text-amber-300">
                            {t("uiQuestSettings.pieFrozenOn")} {new Date((quest as any).pie_frozen_at).toLocaleDateString()}
                          </p>
                          <p className="text-xs text-muted-foreground mt-1">
                            {t("uiQuestSettings.distributionIsLockedToTheFrozen")}
                          </p>
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={async () => {
                              if (!confirm(t("uiQuestSettings.freezeThePieThisCreatesAn"))) return;
                              await supabase.from("quests").update({
                                pie_frozen_at: new Date().toISOString(),
                              } as any).eq("id", questId);
                              qc.invalidateQueries({ queryKey: ["quest-settings", questId] });
                              toast({ title: t("uiQuestSettings.pieFrozen") });
                            }}
                          >
                            {t("uiQuestSettings.freezePie")}
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* ── Contract (NEW — OCU only) ── */}
              {activeTab === "contract" && (
                <div className="space-y-5 max-w-2xl">
                  {ocuEnabled ? (
                    <ContractTab quest={quest} isAdmin={true} onEnableOCU={() => toggleOCU(true)} />
                  ) : (
                    <OCUUpgradePrompt onEnable={() => toggleOCU(true)} canEnable={true} />
                  )}
                </div>
              )}

              {/* ── Exit Protocol (NEW — OCU only) ── */}
              {activeTab === "exit" && (
                <div className="space-y-5 max-w-lg">
                  {ocuEnabled ? (
                    questGuild?.guilds ? (
                      <ExitProtocolSettings guild={questGuild.guilds} guildId={questGuild.guild_id} />
                    ) : (
                      <div className="rounded-xl border border-border bg-card p-5">
                        <p className="text-sm text-muted-foreground">
                          {t("uiQuestSettings.exitProtocolSettingsAreManagedAt")}
                        </p>
                      </div>
                    )
                  ) : (
                    <OCUUpgradePrompt onEnable={() => toggleOCU(true)} canEnable={true} />
                  )}
                </div>
              )}

              {/* ── Fundraising ── */}
              {activeTab === "fundraising" && (
                <div className="space-y-5 max-w-2xl">
                  {/* Quick top-up */}
                  <div className="rounded-xl border border-border bg-card p-5 space-y-3">
                    <h3 className="font-display font-semibold flex items-center gap-2">
                      <CurrencyIcon currency="coins" className="h-4 w-4" /> {t("uiQuestSettings.directTopUp")}
                    </h3>
                    <p className="text-sm text-muted-foreground">{t("uiQuestSettings.addFundsDirectlyToTheQuest")}</p>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" onClick={() => setAddCoinsOpen(true)}>
                        <Plus className="h-3.5 w-3.5 mr-1" /> {t("uiQuestSettings.addCoins2")}
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setAddCtgOpen(true)}>
                        <Plus className="h-3.5 w-3.5 mr-1" /> {t("uiQuestSettings.addCtg2")}
                      </Button>
                    </div>
                    <div className="rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground space-y-1">
                      <p><strong>{t("uiQuestSettings.coinsInEscrow")}</strong> {coinsEscrow.toLocaleString()} (≈ €{(coinsEscrow * coinsRate).toFixed(2)})</p>
                      <p><strong>{t("uiQuestSettings.ctgInEscrow")}</strong> {ctgEscrow.toLocaleString()}</p>
                    </div>
                  </div>

                  {/* Dual-currency campaigns */}
                  <div className="grid gap-5 md:grid-cols-2">
                    {/* Coins Campaigns */}
                    <CampaignSection
                      emoji="🟩"
                      label={t("uiQuestSettings.coins")}
                      campaigns={campaigns.filter((c: any) => (c.campaign_currency || "coins") === "coins" || (c.type === "FIAT" && !c.campaign_currency))}
                      isLoading={campaignsLoading}
                      coinsRate={coinsRate}
                      onNew={() => openNewCampaign("coins")}
                      onEdit={openEditCampaign}
                      onDelete={deleteCampaign}
                      onCancel={cancelCampaign}
                      onDispatch={dispatchCampaign}
                    />

                    {/* $CTG Campaigns */}
                    <CampaignSection
                      emoji="🌱"
                      label="$CTG"
                      campaigns={campaigns.filter((c: any) => c.campaign_currency === "ctg" || (c.type === "CREDITS" && !c.campaign_currency))}
                      isLoading={campaignsLoading}
                      coinsRate={coinsRate}
                      onNew={() => openNewCampaign("ctg")}
                      onEdit={openEditCampaign}
                      onDelete={deleteCampaign}
                      onCancel={cancelCampaign}
                      onDispatch={dispatchCampaign}
                    />
                  </div>

                  {/* Fundraising toggle */}
                  <div className="rounded-xl border border-border bg-card p-5 space-y-3">
                    <div className="flex items-center gap-3">
                      <Switch id="settingsFundraising" checked={allowFundraising} onCheckedChange={setAllowFundraising} />
                      <label htmlFor="settingsFundraising" className="text-sm font-medium">{t("uiQuestSettings.allowCommunityFundraising")}</label>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {t("uiQuestSettings.whenEnabledAnyLoggedInUser")}
                    </p>
                    <Button size="sm" onClick={saveFundraising}>
                      <Save className="h-4 w-4 mr-1" /> {t("uiQuestSettings.save")}
                    </Button>
                  </div>
                </div>
              )}

              {/* ── Needs ── */}
              {activeTab === "needs" && (
                <div className="space-y-5 max-w-lg">
                  <div className="rounded-xl border border-border bg-card p-5 space-y-4">
                    <div>
                      <h3 className="font-display font-semibold flex items-center gap-2">
                        <Lightbulb className="h-4 w-4 text-primary" /> {t("uiQuestSettings.questNeeds")}
                      </h3>
                      <p className="text-sm text-muted-foreground mt-1">
                        {t("uiQuestSettings.listWhatThisQuestRequiresSkills")}
                      </p>
                    </div>
                    <QuestNeedsManager questId={questId} questOwnerId={quest.created_by_user_id} />
                  </div>
                </div>
              )}

              {/* ── Features ── */}
              {activeTab === "features" && (
                <div className="space-y-5 max-w-lg">
                  <div className="rounded-xl border border-border bg-card p-5 space-y-4">
                    <h3 className="font-display font-semibold flex items-center gap-2">
                      <Puzzle className="h-4 w-4 text-primary" /> {t("uiQuestSettings.questFeatures")}
                    </h3>
                    <p className="text-sm text-muted-foreground">{t("uiQuestSettings.enableOrDisableToolsForThis")}</p>
                    <div className="space-y-3">
                      {[
                        { key: "rituals", label: t("uiQuestSettings.rituals"), desc: t("uiQuestSettings.recurringSessionsWithVideoCallsAnd"), icon: Calendar },
                        { key: "subtasks", label: t("uiQuestSettings.subtasks"), desc: t("uiQuestSettings.breakTheQuestIntoSmallerAssignable"), icon: ListChecks },
                        { key: "discussion", label: t("uiQuestSettings.discussion"), desc: t("uiQuestSettings.feedAndCommentThreadForThe"), icon: MessageCircle },
                      ].map(({ key, label, desc, icon: Icon }) => (
                        <div key={key} className="flex items-center justify-between rounded-lg border border-border bg-card p-3">
                          <div className="flex items-center gap-3">
                            <Icon className="h-4 w-4 text-muted-foreground" />
                            <div>
                              <span className="text-sm font-medium">{label}</span>
                              <p className="text-xs text-muted-foreground">{desc}</p>
                            </div>
                          </div>
                          <Switch checked={featuresConfig[key]} onCheckedChange={() => toggleFeature(key)} />
                        </div>
                      ))}
                    </div>
                    <Button onClick={saveFeatures} size="sm"><Save className="h-4 w-4 mr-1" /> {t("uiQuestSettings.saveFeatures")}</Button>
                  </div>
                </div>
              )}

              {/* ── Access ── */}
              {activeTab === "access" && <QuestAccessSettings questId={questId} />}

              {/* ── Registre : classe, personnes et niveaux, entités liées ── */}
              {activeTab === "register" && <QuestRegisterSettings questId={questId} />}

              {/* ── Web Visibility ── */}
              {activeTab === "web" && (
                <div className="space-y-5 max-w-lg">
                  <WebVisibilityEditor
                    entityId={questId}
                    entityTable="quests"
                    initialVisibility={(quest as any).public_visibility || "private"}
                    initialScopes={(quest as any).web_scopes || []}
                    initialTags={(quest as any).web_tags || []}
                    initialFeaturedOrder={(quest as any).featured_order ?? null}
                    onSaved={() => qc.invalidateQueries({ queryKey: ["quest-settings", questId] })}
                  />
                </div>
              )}

              {/* ── Danger Zone ── */}
              {activeTab === "danger" && (
                <div className="space-y-5 max-w-lg">
                  {!isCancelled ? (
                    <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-5 space-y-4">
                      <h3 className="font-display font-semibold flex items-center gap-2 text-destructive">
                        <AlertTriangle className="h-4 w-4" /> {t("uiQuestSettings.dangerZone")}
                      </h3>
                      <p className="text-sm text-muted-foreground">{t("uiQuestSettings.theseActionsAreIrreversibleProceedWith")}</p>
                      <div className="flex flex-wrap gap-3">
                        <Button
                          variant="outline"
                          size="sm"
                          className="text-orange-600 border-orange-500/30 hover:bg-orange-500/10"
                          onClick={async () => {
                            if (!confirm(t("uiQuestSettings.cancelThisQuestCreditContributionsWill"))) return;
                            if ((quest as any).funding_type === "CREDITS" && (quest as any).escrow_credits > 0) {
                              await supabase.rpc("refund_quest_funding" as any, { _quest_id: quest.id });
                            }
                            await supabase.from("quests").update({ status: "CANCELLED" } as any).eq("id", quest.id);
                            qc.invalidateQueries({ queryKey: ["quest", questId] });
                            qc.invalidateQueries({ queryKey: ["quest-settings", questId] });
                            toast({ title: t("uiQuestSettings.questCancelled") });
                          }}
                        >
                          <Ban className="h-4 w-4 mr-1" /> {t("uiQuestSettings.cancelQuestRefund")}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="text-destructive border-destructive/30 hover:bg-destructive/10"
                          onClick={async () => {
                            if (!confirm(t("uiQuestSettings.areYouSureYouWantTo"))) return;
                            // Par une fonction qui décide des droits : une écriture directe, relue ensuite, était refusée aux responsables.
                      const { error: removeError } = await supabase.rpc("set_entity_deleted", { p_kind: "quest", p_id: quest.id, p_deleted: true });
                      if (removeError) { toast({ title: t("deletedEntity.deleteFailed"), description: removeError.message, variant: "destructive" }); return; }
                            toast({ title: t("uiQuestSettings.questDeleted") });
                            navigate("/explore?tab=quests");
                          }}
                        >
                          <Trash2 className="h-4 w-4 mr-1" /> {t("uiQuestSettings.deleteQuest")}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-border bg-card p-5">
                      <p className="text-sm text-muted-foreground">{t("uiQuestSettings.thisQuestHasBeenCancelledNo")}</p>
                    </div>
                  )}
                </div>
              )}

            </motion.div>
          </div>
        </div>
      </div>

      {/* ── Campaign Create/Edit Dialog ── */}
      <CreateCampaignDialog
        open={campaignDialogOpen}
        onOpenChange={setCampaignDialogOpen}
        currency={campaignDialogCurrency}
        questId={questId}
        ocuEnabled={ocuEnabled}
        editingCampaign={editingCampaign}
      />

      {/* ── Add Coins Dialog ── */}
      <Dialog open={addCoinsOpen} onOpenChange={setAddCoinsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("uiQuestSettings.addCoinsToQuestPool")}</DialogTitle>
            <DialogDescription>{t("uiQuestSettings.deductCoinsFromYourWalletAnd")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {t("uiQuestSettings.yourBalance")} <strong>{((userProfile as any)?.coins_balance ?? 0).toLocaleString()}</strong> {t("uiQuestSettings.coins2")}
            </p>
            <Input
              type="number"
              min={1}
              value={addCoinsAmount}
              onChange={(e) => setAddCoinsAmount(e.target.value)}
              placeholder={t("uiQuestSettings.amount")}
            />
            {Number(addCoinsAmount) > ((userProfile as any)?.coins_balance ?? 0) && (
              <p className="text-xs text-destructive">{t("uiQuestSettings.insufficientCoinsBalance")}</p>
            )}
            <p className="text-xs text-muted-foreground">
              ≈ €{(Number(addCoinsAmount || 0) * coinsRate).toFixed(2)}
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddCoinsOpen(false)}>{t("uiQuestSettings.cancel")}</Button>
            <Button onClick={() => addFundsToPool("coins")} disabled={addingSaving || !addCoinsAmount}>
              {addingSaving && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
              {t("uiQuestSettings.addCoins")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Add $CTG Dialog ── */}
      <Dialog open={addCtgOpen} onOpenChange={setAddCtgOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("uiQuestSettings.addCtgToQuestPool")}</DialogTitle>
            <DialogDescription>{t("uiQuestSettings.ctgIsFrozenFromDemurrageWhile")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {t("uiQuestSettings.yourBalance")} <strong>{((userProfile as any)?.ctg_balance ?? 0).toLocaleString()}</strong> 🌱 $CTG
            </p>
            <Input
              type="number"
              min={1}
              value={addCtgAmount}
              onChange={(e) => setAddCtgAmount(e.target.value)}
              placeholder={t("uiQuestSettings.amount")}
            />
            {Number(addCtgAmount) > ((userProfile as any)?.ctg_balance ?? 0) && (
              <p className="text-xs text-destructive">{t("uiQuestSettings.insufficientCtgBalance")}</p>
            )}
            <p className="text-xs text-muted-foreground">
              {t("uiQuestSettings.ctgIsNotFiatBackedIt")}
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddCtgOpen(false)}>{t("uiQuestSettings.cancel")}</Button>
            <Button onClick={() => addFundsToPool("ctg")} disabled={addingSaving || !addCtgAmount}>
              {addingSaving && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
              {t("uiQuestSettings.addCtg")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageShell>
  );
}

/* ─── Campaign Section (used in Fundraising tab) ─── */
function CampaignSection({
  emoji, label, campaigns, isLoading, coinsRate, onNew, onEdit, onDelete, onCancel, onDispatch,
}: {
  emoji: string; label: string; campaigns: any[]; isLoading: boolean; coinsRate: number;
  onNew: () => void; onEdit: (c: any) => void; onDelete: (id: string) => void;
  onCancel: (id: string) => void; onDispatch: (c: any) => void;
}) {
  const { t } = useTranslation();
  const statusStyle = (s: string) => {
    if (s === "ACTIVE") return "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30";
    if (s === "COMPLETED") return "bg-primary/10 text-primary border-primary/30";
    if (s === "CANCELLED") return "bg-muted text-muted-foreground border-border";
    return "bg-muted text-muted-foreground";
  };

  return (
    <div className="rounded-xl border border-border bg-card p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-display font-semibold text-sm flex items-center gap-2">
          <span className="text-lg">{emoji}</span> {label} {t("uiQuestSettings.campaigns")}
        </h3>
        <Button size="sm" variant="outline" onClick={onNew}>
          <Plus className="h-3.5 w-3.5 mr-1" /> {t("uiQuestSettings.new")}
        </Button>
      </div>

      {isLoading ? (
        <Loader2 className="h-5 w-5 animate-spin mx-auto" />
      ) : campaigns.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-4">{t("uiQuestSettings.no")} {label} {t("uiQuestSettings.campaignsYet")}</p>
      ) : (
        <div className="space-y-2">
          {campaigns.map((c: any) => {
            const threshold = Number(c.threshold_amount) || Number(c.goal_amount) || 0;
            const raised = Number(c.raised_amount) || 0;
            const pct = threshold > 0 ? Math.min(100, Math.round((raised / threshold) * 100)) : 0;
            const isThresholdReached = !!c.threshold_reached_at;
            const isDispatched = !!c.dispatched_at;
            const isActive = c.status === "ACTIVE";

            let statusLabel = c.status;
            if (isDispatched) statusLabel = "DISPATCHED";
            else if (isThresholdReached) statusLabel = "THRESHOLD REACHED";

            return (
              <div key={c.id} className="rounded-lg border border-border bg-background p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-sm">{c.title || `${label} campaign`}</span>
                      <Badge variant="outline" className={`text-[10px] ${statusStyle(statusLabel)}`}>
                        {statusLabel}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {raised.toLocaleString()} / {threshold.toLocaleString()} {label} — {pct}%
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {isActive && (
                      <>
                        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => onEdit(c)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => onCancel(c.id)}>
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </>
                    )}
                    {!isActive && (
                      <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => onDelete(c.id)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>

                {threshold > 0 && (
                  <div className="w-full bg-muted rounded-full h-1.5">
                    <div className="bg-primary rounded-full h-1.5 transition-all" style={{ width: `${pct}%` }} />
                  </div>
                )}

                {isThresholdReached && !isDispatched && (
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-emerald-600 dark:text-emerald-400">
                      {t("uiQuestSettings.thresholdReached")} {c.threshold_reached_at ? new Date(c.threshold_reached_at).toLocaleDateString() : ""}
                    </span>
                    {c.dispatch_mode === "manual" && (
                      <Button size="sm" variant="default" className="h-6 text-xs" onClick={() => onDispatch(c)}>
                        {t("uiQuestSettings.dispatch")}
                      </Button>
                    )}
                  </div>
                )}

                {isDispatched && (
                  <p className="text-xs text-muted-foreground">
                    {t("uiQuestSettings.dispatched")} {c.dispatched_at ? new Date(c.dispatched_at).toLocaleDateString() : ""}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
