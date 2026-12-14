import { useState, useEffect } from "react";
import { METHODOLOGIES_TAB_PATH } from "@/lib/exploreTabs";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Compass, Loader2, Sparkles, X, RotateCcw, Check, Tag, Globe, Lightbulb, Plus, Pencil, Trash2, MapPin } from "lucide-react";
import { QuestNature } from "@/types/enums";
import {
  QUEST_NATURE_LABELS,
  QUEST_NATURE_DESCRIPTIONS,
  QUEST_NATURE_ICONS,
} from "@/lib/questTypes";
import { UrlScrapePanel } from "@/components/UrlScrapePanel";
import { SearchableTagPicker } from "@/components/SearchableTagPicker";
import { translateTopicName } from "@/lib/entityLabels";
import { AIWriterButton } from "@/components/AIWriterButton";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { guildDuesErrorKey } from "@/hooks/useGuildMembership";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTopics, useTerritories } from "@/hooks/useSupabaseData";
import { usePlanLimits, EXTRA_QUEST_CREDIT_COST } from "@/hooks/usePlanLimits";
import { useRateLimit } from "@/hooks/useRateLimit";
import { useXpCredits } from "@/hooks/useXpCredits";
import { usePersona } from "@/hooks/usePersona";
import { XP_EVENT_TYPES } from "@/lib/xpCreditsConfig";
import { CommissionEstimator } from "@/components/quest/CommissionEstimator";
import { FundingPoolWizard } from "@/components/quest/FundingPoolWizard";
import { PageShell } from "@/components/PageShell";
import { autoFollowEntity } from "@/hooks/useFollow";
import { notifyQuestCreated } from "@/lib/broadcastNotifications";
import { ImageUpload } from "@/components/ImageUpload";
import { XpSpendDialog } from "@/components/XpSpendDialog";
import { useAcceptedPartners } from "@/hooks/useQuestHosts";
import { useCoinsRate } from "@/hooks/useCoinsRate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Shield, Building2, Handshake, X as XIcon } from "lucide-react";
import { NEED_CATEGORIES, NEED_STATUSES } from "@/components/quest/QuestNeedsManager";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { TerritoryCreateWizard } from "@/components/territory/TerritoryCreateWizard";
import { matchesSearch } from "@/lib/searchText";

interface AiSuggestion {
  description: string;
  subtasks: { title: string; description: string }[];
  rewardXp: number;
  creditBudget: number;
  suggestedHouses: string[];
  suggestedTerritories: string[];
  suggestedCollaborators: string[];
  fundingGoal: number | null;
  microcopy: string;
}

export default function QuestCreate() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { guildId, companyId } = useParams<{ guildId?: string; companyId?: string }>();
  const currentUser = useCurrentUser();
  const qc = useQueryClient();
  const limits = usePlanLimits();
  const { checkRateLimit, isChecking } = useRateLimit();
  const { grantXp } = useXpCredits();
  const { persona } = usePersona();

  const { data: topics } = useTopics();
  const { data: territories } = useTerritories();

  // Let user pick an entity if none provided via URL params
  const [chosenEntityType, setChosenEntityType] = useState<"GUILD" | "COMPANY" | "PERSONAL" | null>(
    guildId ? "GUILD" : companyId ? "COMPANY" : null
  );
  const [chosenEntityId, setChosenEntityId] = useState<string | null>(guildId || companyId || null);

  // Fetch user's guilds and companies for the entity picker
  const { data: userGuilds } = useQuery({
    queryKey: ["user-guilds-for-quest", currentUser.id],
    enabled: !!currentUser.id && !guildId && !companyId,
    queryFn: async () => {
      const { data } = await supabase
        .from("guild_members")
        .select("guild_id, role, guilds:guild_id(id, name, logo_url, is_deleted)")
        .eq("user_id", currentUser.id)
        .in("role", ["ADMIN"]);
      return (data ?? [])
        .map((m: any) => m.guilds)
        .filter((g: any) => g && !g.is_deleted);
    },
  });

  const { data: userCompanies } = useQuery({
    queryKey: ["user-companies-for-quest", currentUser.id],
    enabled: !!currentUser.id && !guildId && !companyId,
    queryFn: async () => {
      const { data } = await supabase
        .from("company_members")
        .select("company_id, role, companies:company_id(id, name, logo_url, is_deleted)")
        .eq("user_id", currentUser.id)
        .in("role", ["OWNER", "ADMIN"]);
      return (data ?? [])
        .map((m: any) => m.companies)
        .filter((c: any) => c && !c.is_deleted);
    },
  });

  // Effective IDs (from URL params or user selection)
  const effectiveGuildId = chosenEntityType === "GUILD" ? chosenEntityId : guildId || null;
  const effectiveCompanyId = chosenEntityType === "COMPANY" ? chosenEntityId : companyId || null;

  const { data: guild } = useQuery({
    queryKey: ["guild-for-quest", effectiveGuildId],
    enabled: !!effectiveGuildId,
    queryFn: async () => {
      const { data } = await supabase.from("guilds").select("id, name, logo_url, ocu_default_enabled").eq("id", effectiveGuildId!).maybeSingle();
      return data;
    },
  });

  // Auto-enable OCU moved below state declarations (useEffect)

  const { data: company } = useQuery({
    queryKey: ["company-for-quest", effectiveCompanyId],
    enabled: !!effectiveCompanyId,
    queryFn: async () => {
      const { data } = await supabase.from("companies").select("id, name, logo_url").eq("id", effectiveCompanyId!).maybeSingle();
      return data;
    },
  });

  // Auto-populate topics and territories from the parent unit
  const { data: unitTopics } = useQuery({
    queryKey: ["unit-topics-for-quest", effectiveGuildId, effectiveCompanyId],
    enabled: !!effectiveGuildId || !!effectiveCompanyId,
    queryFn: async () => {
      if (effectiveGuildId) {
        const { data } = await supabase.from("guild_topics").select("topic_id").eq("guild_id", effectiveGuildId);
        return data?.map(r => r.topic_id) ?? [];
      }
      if (effectiveCompanyId) {
        const { data } = await supabase.from("company_topics").select("topic_id").eq("company_id", effectiveCompanyId);
        return data?.map(r => r.topic_id) ?? [];
      }
      return [];
    },
  });

  const { data: unitTerritories } = useQuery({
    queryKey: ["unit-territories-for-quest", effectiveGuildId, effectiveCompanyId],
    enabled: !!effectiveGuildId || !!effectiveCompanyId,
    queryFn: async () => {
      if (effectiveGuildId) {
        const { data } = await supabase.from("guild_territories").select("territory_id").eq("guild_id", effectiveGuildId);
        return data?.map(r => r.territory_id) ?? [];
      }
      if (effectiveCompanyId) {
        const { data } = await supabase.from("company_territories").select("territory_id").eq("company_id", effectiveCompanyId);
        return data?.map(r => r.territory_id) ?? [];
      }
      return [];
    },
  });

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [rewardXp, setRewardXp] = useState("100");
  const [coverImageUrl, setCoverImageUrl] = useState<string | undefined>();
  const [isDraft, setIsDraft] = useState(false);
  const [searchParams] = useSearchParams();

  // Prefill from URL params (Pi integration)
  useEffect(() => {
    const prefillTitle = searchParams.get("prefill_title");
    const prefillType = searchParams.get("prefill_type");
    if (prefillTitle) setTitle(decodeURIComponent(prefillTitle));
    if (prefillType) setQuestNature(prefillType as QuestNature);
  }, []);
  const [questStatus, setQuestStatus] = useState<string>("OPEN");
  const [selectedTopics, setSelectedTopics] = useState<string[]>([]);
  const [topicFilter, setTopicFilter] = useState<"all" | "topics" | "houses">("all");
  const [selectedTerritories, setSelectedTerritories] = useState<string[]>([]);
  const [territoryFilter, setTerritoryFilter] = useState<"all" | "location" | "bioregion">("all");
  const [monetizationType, setMonetizationType] = useState("FREE");
  const [isMonetized, setIsMonetized] = useState(false);
  const [creditReward, setCreditReward] = useState("0");
  const [priceFiat, setPriceFiat] = useState("0");
  const [submitting, setSubmitting] = useState(false);
  const [showXpDialog, setShowXpDialog] = useState(false);
  const [creditBudget, setCreditBudget] = useState("0");
  const [allowFundraising, setAllowFundraising] = useState(false);
  const [fundingGoalCredits, setFundingGoalCredits] = useState("");
  const [fundingType, setFundingType] = useState<"CREDITS" | "FIAT">("CREDITS");
  const [openForProposals, setOpenForProposals] = useState(false);
  const [missionBudgetMin, setMissionBudgetMin] = useState("");
  const [missionBudgetMax, setMissionBudgetMax] = useState("");
  const [paymentType, setPaymentType] = useState("INVOICE");
  const [questNature, setQuestNature] = useState(QuestNature.PROJECT);
  const [websiteUrl, setWebsiteUrl] = useState("");

  // Dual funding pools
  const [coinsBudget, setCoinsBudget] = useState("0");
  const [ctgBudgetVal, setCtgBudgetVal] = useState("0");
  const [coinsEnabled, setCoinsEnabled] = useState(false);
  const [ctgEnabled, setCtgEnabled] = useState(false);
  const [ocuEnabled, setOcuEnabled] = useState(false);
  const { rate: coinEurRate, toEur } = useCoinsRate();

  // Local needs (saved after quest creation)
  interface LocalNeed { id: string; title: string; description: string; category: string; status: string; }
  const [localNeeds, setLocalNeeds] = useState<LocalNeed[]>([]);
  const [needDialogOpen, setNeedDialogOpen] = useState(false);
  const [editingNeedId, setEditingNeedId] = useState<string | null>(null);
  const [needForm, setNeedForm] = useState({ title: "", description: "", category: "GENERAL", status: "OPEN" });

  const openCreateNeed = () => { setEditingNeedId(null); setNeedForm({ title: "", description: "", category: "GENERAL", status: "OPEN" }); setNeedDialogOpen(true); };
  const openEditNeed = (n: LocalNeed) => { setEditingNeedId(n.id); setNeedForm({ title: n.title, description: n.description, category: n.category, status: n.status }); setNeedDialogOpen(true); };
  const saveLocalNeed = () => {
    if (!needForm.title.trim()) return;
    if (editingNeedId) {
      setLocalNeeds(prev => prev.map(n => n.id === editingNeedId ? { ...n, ...needForm } : n));
    } else {
      setLocalNeeds(prev => [...prev, { ...needForm, id: crypto.randomUUID() }]);
    }
    setNeedDialogOpen(false);
  };
  const deleteLocalNeed = (id: string) => setLocalNeeds(prev => prev.filter(n => n.id !== id));

  // Territory wizard overlay
  const [showTerritoryWizard, setShowTerritoryWizard] = useState(false);

  // Auto-enable OCU if the guild has ocu_default_enabled
  useEffect(() => {
    if (guild && (guild as any).ocu_default_enabled && !ocuEnabled) {
      setOcuEnabled(true);
    }
  }, [guild]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fetch user wallet balances
  const { data: walletData } = useQuery({
    queryKey: ["user-wallet-for-quest", currentUser.id],
    enabled: !!currentUser.id,
    queryFn: async () => {
      const { data } = await supabase
        .from("profiles")
        .select("coins_balance, ctg_balance")
        .eq("user_id", currentUser.id)
        .maybeSingle();
      return {
        coinsBalance: Number((data as any)?.coins_balance ?? 0),
        ctgBalance: Number((data as any)?.ctg_balance ?? 0),
      };
    },
  });
  const coinsBalance = walletData?.coinsBalance ?? 0;
  const ctgBalance = walletData?.ctgBalance ?? 0;

  // Co-hosts state
  const primaryEntityType = effectiveGuildId ? "GUILD" as const : effectiveCompanyId ? "COMPANY" as const : undefined;
  const primaryEntityId = effectiveGuildId || effectiveCompanyId || undefined;
  const { data: availablePartners } = useAcceptedPartners(primaryEntityType, primaryEntityId);
  const [selectedCoHosts, setSelectedCoHosts] = useState<{ entityType: "GUILD" | "COMPANY"; entityId: string; name: string; logo_url: string | null }[]>([]);

  // AI state
  const [aiKeywords, setAiKeywords] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSuggestion, setAiSuggestion] = useState<AiSuggestion | null>(null);
  const [aiSubtasks, setAiSubtasks] = useState<{ title: string; description: string; accepted: boolean; ctg_reward: number }[]>([]);

  // Pre-populate topics & territories from the parent unit
  useEffect(() => {
    if (unitTopics && unitTopics.length > 0) {
      setSelectedTopics(prev => [...new Set([...prev, ...unitTopics])]);
    }
  }, [unitTopics]);

  useEffect(() => {
    if (unitTerritories && unitTerritories.length > 0) {
      setSelectedTerritories(prev => [...new Set([...prev, ...unitTerritories])]);
    }
  }, [unitTerritories]);

  const contextLabel = guild?.name ?? company?.name ?? (chosenEntityType === "PERSONAL" ? "Personal" : "Select an entity below");

  const generateWithAI = async () => {
    if (!title.trim()) {
      toast({ title: t("uiQuestCreate.enterATitleFirst"), description: t("uiQuestCreate.theAiNeedsAtLeastA"), variant: "destructive" });
      return;
    }
    setAiLoading(true);
    try {
      const houseNames = (topics ?? []).filter(t => selectedTopics.includes(t.id)).map(t => t.name);
      const territoryNames = (territories ?? []).filter(t => selectedTerritories.includes(t.id)).map(t => t.name);

      const { data, error } = await supabase.functions.invoke("quest-assist", {
        body: {
          title: title.trim(),
          keywords: aiKeywords.trim(),
          persona,
          houses: houseNames,
          territories: territoryNames,
          xpLevel: (currentUser as any)?.xp_level ?? 1,
        },
      });

      if (error) throw error;
      if (data?.error) {
        toast({ title: t("uiQuestCreate.aiUnavailable"), description: data.error, variant: "destructive" });
        return;
      }

      setAiSuggestion(data);
      setAiSubtasks((data.subtasks || []).map((s: any) => ({ ...s, accepted: true, ctg_reward: 1 })));
      toast({ title: t("uiQuestCreate.aiSuggestionsReady"), description: data.microcopy || t("uiQuestCreate.reviewAndEditBelow") });
    } catch (e: any) {
      toast({ title: t("uiQuestCreate.aiGenerationFailed"), description: e.message || t("uiQuestCreate.pleaseTryAgain"), variant: "destructive" });
    } finally {
      setAiLoading(false);
    }
  };

  const acceptDescription = () => {
    if (aiSuggestion) setDescription(aiSuggestion.description);
    toast({ title: t("uiQuestCreate.descriptionApplied") });
  };

  const acceptXpAndBudget = () => {
    if (!aiSuggestion) return;
    setRewardXp(String(aiSuggestion.rewardXp));
    if (aiSuggestion.creditBudget > 0) {
      setCoinsBudget(String(aiSuggestion.creditBudget));
      setCoinsEnabled(true);
    }
    if (aiSuggestion.fundingGoal) {
      setFundingGoalCredits(String(aiSuggestion.fundingGoal));
      setAllowFundraising(true);
    }
    toast({ title: t("uiQuestCreate.xpBudgetApplied") });
  };

  const acceptHouses = () => {
    if (!aiSuggestion || !topics) return;
    const matching = topics.filter(t => aiSuggestion.suggestedHouses.some(h => matchesSearch(t.name, h)));
    const newIds = [...new Set([...selectedTopics, ...matching.map(t => t.id)])];
    setSelectedTopics(newIds);
    toast({ title: `${matching.length} Topics added` });
  };

  const acceptTerritories = () => {
    if (!aiSuggestion || !territories) return;
    const matching = territories.filter(t => aiSuggestion.suggestedTerritories.some(st => matchesSearch(t.name, st)));
    const newIds = [...new Set([...selectedTerritories, ...matching.map(t => t.id)])];
    setSelectedTerritories(newIds);
    toast({ title: `${matching.length} Territories added` });
  };

  const doCreate = async () => {
    if (!title.trim()) return;

    const finalCoinsBudget = coinsEnabled ? (Number(coinsBudget) || 0) : 0;
    const finalCtgBudget = ctgEnabled ? (Number(ctgBudgetVal) || 0) : 0;

    // Validate Coins balance
    if (finalCoinsBudget > 0 && finalCoinsBudget > coinsBalance) {
      toast({ title: t("uiQuestCreate.insufficientCoins"), description: `Your Coins balance is ${coinsBalance.toFixed(0)}.`, variant: "destructive" });
      return;
    }
    // Validate CTG balance
    if (finalCtgBudget > 0 && finalCtgBudget > ctgBalance) {
      toast({ title: t("uiQuestCreate.insufficientCtg"), description: `Your $CTG balance is ${ctgBalance.toFixed(1)}.`, variant: "destructive" });
      return;
    }

    setSubmitting(true);
    try {
      const allowed = await checkRateLimit("quest_creation");
      if (!allowed) { setSubmitting(false); return; }

      const fiatCents = isMonetized ? (Number(priceFiat) || 0) : 0;
      const credits = isMonetized ? (Number(creditReward) || 0) : 0;
      const monType = isMonetized ? (fiatCents > 0 ? "PAID" : credits > 0 ? "MIXED" : "FREE") : "FREE";
      const finalStatus = (isDraft || questNature === QuestNature.IDEA) ? "DRAFT" : questStatus;

      const { data: quest, error } = await supabase
        .from("quests")
        .insert({
          title: title.trim(),
          description: description.trim() || null,
          website_url: websiteUrl.trim() || null,
          cover_image_url: coverImageUrl || null,
          status: finalStatus as any,
          monetization_type: monType as any,
          reward_xp: Number(rewardXp) || 100,
          is_featured: false,
          created_by_user_id: currentUser.id,
          guild_id: effectiveGuildId || null,
          company_id: effectiveCompanyId || null,
          is_draft: isDraft,
          credit_reward: credits,
          price_fiat: fiatCents,
          price_currency: "EUR",
          payout_user_id: currentUser.id,
          coins_budget: finalCoinsBudget,
          coins_escrow: finalCoinsBudget,
          coins_escrow_status: finalCoinsBudget > 0 ? "active" : "idle",
          ctg_budget: finalCtgBudget,
          ctg_escrow: finalCtgBudget,
          ctg_escrow_status: finalCtgBudget > 0 ? "active" : "idle",
          ctg_escrow_frozen_at: finalCtgBudget > 0 ? new Date().toISOString() : null,
          ocu_enabled: ocuEnabled,
          allow_fundraising: allowFundraising,
          funding_goal_credits: fundingGoalCredits ? Number(fundingGoalCredits) : null,
          funding_type: fundingType,
          mission_budget_min: missionBudgetMin ? Number(missionBudgetMin) : null,
          mission_budget_max: missionBudgetMax ? Number(missionBudgetMax) : null,
          payment_type: paymentType,
          quest_nature: questNature,
        } as any)
        .select()
        .single();

      if (error) {
        const duesKey = guildDuesErrorKey(error.message);
        toast({ title: t("uiQuestCreate.failedToCreateQuest"), description: duesKey ? t(duesKey) : error.message, variant: "destructive" });
        return;
      }

      if (selectedTopics.length > 0) {
        await supabase.from("quest_topics").insert(
          selectedTopics.map((topicId) => ({ quest_id: quest.id, topic_id: topicId }))
        );
      }

      if (selectedTerritories.length > 0) {
        await supabase.from("quest_territories").insert(
          selectedTerritories.map((territoryId) => ({ quest_id: quest.id, territory_id: territoryId }))
        );
      }

      // Insert local needs + auto-post updates for each
      if (localNeeds.length > 0) {
        await supabase.from("quest_needs" as any).insert(
          localNeeds.map(n => ({
            quest_id: quest.id,
            title: n.title,
            description: n.description || null,
            category: n.category,
            status: n.status,
            created_by_user_id: currentUser.id,
          }))
        );
        // Post an update for each new opportunity
        await supabase.from("quest_updates").insert(
          localNeeds.map(n => {
            const catLabel = NEED_CATEGORIES.find(c => c.value === n.category)?.label ?? n.category;
            return {
              quest_id: quest.id,
              author_id: currentUser.id,
              title: `🆕 New opportunity: ${n.title}`,
              content: `A new **${catLabel}** opportunity has been posted: **${n.title}**${n.description ? `\n\n${n.description}` : ""}\n\n[View in Explore tab →](/quests/${quest.id}?tab=explore)`,
              type: "OPPORTUNITY",
              visibility: "PUBLIC",
            };
          })
        );
      }

      const acceptedSubtasks = aiSubtasks.filter(s => s.accepted);
      if (acceptedSubtasks.length > 0) {
        await supabase.from("quest_subtasks").insert(
          acceptedSubtasks.map((s, i) => ({
            quest_id: quest.id,
            title: s.title,
            description: s.description || null,
            order_index: i,
            status: "TODO",
            ctg_reward: s.ctg_reward ?? 1,
          })) as any
        );
      }

      // Insert quest hosts (PRIMARY + co-hosts)
      if (primaryEntityType && primaryEntityId) {
        await supabase.from("quest_hosts").insert({
          quest_id: quest.id,
          entity_type: primaryEntityType,
          entity_id: primaryEntityId,
          role: "PRIMARY",
          created_by_user_id: currentUser.id,
        } as any);

        await supabase.from("quest_affiliations" as any).insert({
          quest_id: quest.id,
          entity_type: primaryEntityType,
          entity_id: primaryEntityId,
          created_by_user_id: currentUser.id,
        } as any);

        if (selectedCoHosts.length > 0) {
          await supabase.from("quest_hosts").insert(
            selectedCoHosts.map(ch => ({
              quest_id: quest.id,
              entity_type: ch.entityType,
              entity_id: ch.entityId,
              role: "CO_HOST",
              created_by_user_id: currentUser.id,
            })) as any
          );

          await supabase.from("quest_affiliations" as any).insert(
            selectedCoHosts.map(ch => ({
              quest_id: quest.id,
              entity_type: ch.entityType,
              entity_id: ch.entityId,
              created_by_user_id: currentUser.id,
            })) as any
          );
        }
      }

      await supabase.from("quest_participants").insert({
        quest_id: quest.id,
        user_id: currentUser.id,
        role: "OWNER",
        status: "ACTIVE",
      });

      await limits.recordQuestCreation();

      // Deduct Coins from user wallet
      if (finalCoinsBudget > 0) {
        await supabase.from("coin_transactions").insert({
          user_id: currentUser.id,
          type: "QUEST_BUDGET_ALLOCATED",
          amount: -finalCoinsBudget,
          quest_id: quest.id,
          source: `Quest budget: ${title.trim()}`,
        } as any);
        const newCoins = coinsBalance - finalCoinsBudget;
        await supabase.from("profiles").update({ coins_balance: newCoins } as any).eq("user_id", currentUser.id);
        await supabase.from("quest_funding_contributions" as any).insert({
          quest_id: quest.id,
          funder_user_id: currentUser.id,
          currency: "coins",
          amount: finalCoinsBudget,
        });
      }

      // Deduct $CTG from user wallet
      if (finalCtgBudget > 0) {
        await supabase.from("ctg_transactions" as any).insert({
          user_id: currentUser.id,
          type: "QUEST_BUDGET_ALLOCATED",
          amount: -finalCtgBudget,
          related_entity_id: quest.id,
          related_entity_type: "quest",
          source: `Quest budget: ${title.trim()}`,
        });
        const newCtg = ctgBalance - finalCtgBudget;
        await supabase.from("profiles").update({ ctg_balance: newCtg } as any).eq("user_id", currentUser.id);
        await supabase.from("quest_funding_contributions" as any).insert({
          quest_id: quest.id,
          funder_user_id: currentUser.id,
          currency: "ctg",
          amount: finalCtgBudget,
        });
      }

      await grantXp(currentUser.id, {
        type: XP_EVENT_TYPES.QUEST_CREATED,
        relatedEntityType: "Quest",
        relatedEntityId: quest.id,
      }, true);

      // Auto-follow the new quest
      await autoFollowEntity(currentUser.id, "QUEST", quest.id);

      qc.invalidateQueries({ queryKey: ["quests"] });
      if (effectiveGuildId) qc.invalidateQueries({ queryKey: ["quests-for-guild", effectiveGuildId] });
      // La guilde et les abonnés : la base n'annonce la quête qu'à qui peut la voir.
      notifyQuestCreated(quest.id);
      toast({ title: t("uiQuestCreate.questCreated5Xp") });
      navigate(`/quests/${quest.id}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = () => {
    if (limits.questLimitReached) {
      setShowXpDialog(true);
    } else {
      doCreate();
    }
  };

  const toggleTopic = (id: string) => {
    setSelectedTopics((prev) => prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]);
  };

  const toggleTerritory = (id: string) => {
    setSelectedTerritories((prev) => prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]);
  };

  return (
    <PageShell>
      <XpSpendDialog
        open={showXpDialog}
        onOpenChange={setShowXpDialog}
        canAfford={limits.canAffordExtraQuest}
        xpCost={EXTRA_QUEST_CREDIT_COST}
        userXp={limits.userCredits}
        actionLabel="create an extra quest"
        limitLabel="free quests for this week"
        ctgBalance={limits.userCtgBalance}
        onConfirm={async () => {
          const ok = await limits.spendCredits(EXTRA_QUEST_CREDIT_COST, "Extra quest creation", "QUEST");
          if (ok) doCreate();
        }}
      />

      <div className="max-w-2xl mx-auto">
        <h1 className="font-display text-3xl font-bold flex items-center gap-2 mb-2">
          <Compass className="h-7 w-7 text-primary" /> {t("uiQuestCreate.createQuest")}
        </h1>
        <p className="text-muted-foreground mb-2">
          {t("uiQuestCreate.creatingUnder")} <span className="font-medium text-foreground">{contextLabel}</span>
        </p>

        {/* Entity picker — only shown when no guildId/companyId in URL */}
        {!guildId && !companyId && (
          <Card className="p-4 space-y-3 mb-6">
            <div className="flex items-center gap-2">
              <Building2 className="h-5 w-5 text-primary" />
              <h3 className="text-sm font-semibold">{t("uiQuestCreate.launchFrom")}</h3>
            </div>
            <p className="text-xs text-muted-foreground">
              {t("uiQuestCreate.chooseWhichEntityHostsThisQuest")}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant={chosenEntityType === "PERSONAL" ? "default" : "outline"}
                size="sm"
                className="text-xs"
                onClick={() => { setChosenEntityType("PERSONAL"); setChosenEntityId(null); setSelectedCoHosts([]); }}
              >
                <Compass className="h-3 w-3 mr-1" /> {t("uiQuestCreate.personal")}
              </Button>
              {(userGuilds ?? []).map((g: any) => (
                <Button
                  key={g.id}
                  type="button"
                  variant={chosenEntityType === "GUILD" && chosenEntityId === g.id ? "default" : "outline"}
                  size="sm"
                  className="text-xs"
                  onClick={() => { setChosenEntityType("GUILD"); setChosenEntityId(g.id); setSelectedCoHosts([]); }}
                >
                  <Avatar className="h-4 w-4 mr-1">
                    <AvatarImage src={g.logo_url ?? undefined} />
                    <AvatarFallback className="text-[7px]">{g.name?.[0]}</AvatarFallback>
                  </Avatar>
                  {g.name}
                  <Badge variant="secondary" className="ml-1 text-[8px] px-1 py-0">{t("uiQuestCreate.guild")}</Badge>
                </Button>
              ))}
              {(userCompanies ?? []).map((c: any) => (
                <Button
                  key={c.id}
                  type="button"
                  variant={chosenEntityType === "COMPANY" && chosenEntityId === c.id ? "default" : "outline"}
                  size="sm"
                  className="text-xs"
                  onClick={() => { setChosenEntityType("COMPANY"); setChosenEntityId(c.id); setSelectedCoHosts([]); }}
                >
                  <Avatar className="h-4 w-4 mr-1">
                    <AvatarImage src={c.logo_url ?? undefined} />
                    <AvatarFallback className="text-[7px]">{c.name?.[0]}</AvatarFallback>
                  </Avatar>
                  {c.name}
                  <Badge variant="secondary" className="ml-1 text-[8px] px-1 py-0">{t("uiQuestCreate.company")}</Badge>
                </Button>
              ))}
            </div>
          </Card>
        )}

        {/* Co-hosts selection (only when creating under a guild/company) */}
        {primaryEntityType && primaryEntityId && (availablePartners ?? []).length > 0 && (
          <Card className="p-4 space-y-3 mb-6">
            <div className="flex items-center gap-2">
              <Handshake className="h-5 w-5 text-primary" />
              <h3 className="text-sm font-semibold">{t("uiQuestCreate.coHostsPartnerGuildsCompanies")}</h3>
            </div>
            <p className="text-xs text-muted-foreground">
              {t("uiQuestCreate.invitePartnerGuildsOrCompaniesTo")}
            </p>
            {selectedCoHosts.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {selectedCoHosts.map(ch => (
                  <div key={`${ch.entityType}:${ch.entityId}`} className="flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5">
                    <Avatar className="h-5 w-5">
                      <AvatarImage src={ch.logo_url ?? undefined} />
                      <AvatarFallback className="text-[8px]">{ch.name[0]}</AvatarFallback>
                    </Avatar>
                    <span className="text-xs font-medium">{ch.name}</span>
                    <Badge variant="outline" className="text-[8px] px-1 py-0">
                      {ch.entityType === "GUILD" ? t("uiQuestCreate.guild") : t("uiQuestCreate.company")}
                    </Badge>
                    <button
                      type="button"
                      onClick={() => setSelectedCoHosts(prev => prev.filter(p => !(p.entityType === ch.entityType && p.entityId === ch.entityId)))}
                      className="ml-0.5 text-muted-foreground hover:text-destructive transition-colors"
                    >
                      <XIcon className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {(availablePartners ?? [])
                .filter(p => !selectedCoHosts.some(ch => ch.entityType === p.entityType && ch.entityId === p.entityId))
                .map(p => (
                  <Button
                    key={`${p.entityType}:${p.entityId}`}
                    type="button"
                    variant="outline"
                    size="sm"
                    className="text-xs"
                    onClick={() => setSelectedCoHosts(prev => [...prev, p])}
                  >
                    {p.entityType === "GUILD" ? <Shield className="h-3 w-3 mr-1" /> : <Building2 className="h-3 w-3 mr-1" />}
                    {p.name}
                  </Button>
                ))}
            </div>
          </Card>
        )}

        {/* URL Scrape Panel */}
        <UrlScrapePanel
          topics={topics ?? []}
          territories={territories ?? []}
          onApply={({ title: t, description: d, coverImage, topicIds, territoryIds }) => {
            if (t && !title.trim()) setTitle(t);
            if (d && !description.trim()) setDescription(d);
            if (coverImage && !coverImageUrl) setCoverImageUrl(coverImage);
            if (topicIds.length) setSelectedTopics(prev => [...new Set([...prev, ...topicIds])]);
            if (territoryIds.length) setSelectedTerritories(prev => [...new Set([...prev, ...territoryIds])]);
          }}
        />

        <div className="space-y-5">
          <div>
            <Label htmlFor="title">{t("uiQuestCreate.title")}</Label>
            <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("uiQuestCreate.questTitle")} className="mt-1" />
            <AIWriterButton
              type="rewrite_title"
              context={{ entityType: "quest", keywords: aiKeywords }}
              currentText={title}
              onAccept={(text) => setTitle(text)}
              label={t("uiQuestCreate.rewriteTitleWithAi")}
              className="mt-1"
            />
          </div>

          <div>
            <Label className="text-sm font-semibold">{t("uiQuestCreate.questNature")}</Label>
            <p className="text-xs text-muted-foreground mt-0.5 mb-2">
              {t("uiQuestCreate.whatKindOfIntentIsThis")}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {(Object.values(QuestNature) as QuestNature[]).map((nature) => (
                <button
                  key={nature}
                  type="button"
                  onClick={() => setQuestNature(nature)}
                  className={`rounded-lg border px-3 py-2.5 text-left transition-all ${
                    questNature === nature
                      ? "border-primary bg-primary/10 ring-1 ring-primary"
                      : "border-border bg-background hover:border-muted-foreground/40"
                  }`}
                >
                  <span className="text-lg leading-none">{QUEST_NATURE_ICONS[nature]}</span>
                  <p className="text-sm font-medium mt-1">{t(`questNature.${nature}`, { defaultValue: QUEST_NATURE_LABELS[nature] })}</p>
                  <p className="text-[11px] text-muted-foreground leading-tight mt-0.5">
                    {t(`questNatureHelp.${nature}`, { defaultValue: QUEST_NATURE_DESCRIPTIONS[nature] })}
                  </p>
                </button>
              ))}
            </div>

            {questNature === QuestNature.IDEA && (
              <p className="mt-2 rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
                {t("uiQuestCreate.ideasAreSavedAsDraftsNot")}
              </p>
            )}
            {questNature === QuestNature.METHODOLOGY && (
              <p className="mt-2 rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
                {t("questNatureHelp.methodologyHint")}{" "}
                <Link to={METHODOLOGIES_TAB_PATH} className="underline font-medium text-foreground">{t("questNatureHelp.methodologyLink")}</Link>
              </p>
            )}
          </div>

          {/* Status — only shown for non-IDEA natures */}
          {questNature !== QuestNature.IDEA && (
            <div>
              <Label htmlFor="questStatus">{t("uiQuestCreate.initialStatus")}</Label>
              <select
                id="questStatus"
                value={questStatus}
                onChange={(e) => setQuestStatus(e.target.value)}
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="OPEN">{t("uiQuestCreate.openVisibleAndAcceptingInterest")}</option>
                <option value="OPEN_FOR_PROPOSALS">{t("uiQuestCreate.openForProposals")}</option>
                <option value="ACTIVE">{t("uiQuestCreate.activeContributorsConfirmed")}</option>
              </select>
            </div>
          )}

          {/* AI Generation Section */}
          <Card className="p-4 border-primary/30 bg-primary/5 space-y-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-primary" />
              <h3 className="font-semibold text-sm">{t("uiQuestCreate.generateWithAi")}</h3>
            </div>
            <p className="text-xs text-muted-foreground">
              {t("uiQuestCreate.enterATitleAboveAndOptionally")}
            </p>
            <div>
              <Label htmlFor="aiKeywords" className="text-xs">{t("uiQuestCreate.keywordsNotesOptional")}</Label>
              <Input
                id="aiKeywords"
                value={aiKeywords}
                onChange={(e) => setAiKeywords(e.target.value)}
                placeholder={t("uiQuestCreate.eGCommunityGardenWorkshopsYouth")}
                className="mt-1 text-sm"
              />
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                onClick={generateWithAI}
                disabled={aiLoading || !title.trim()}
                size="sm"
              >
                {aiLoading ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Sparkles className="h-4 w-4 mr-1" />}
                {aiLoading ? t("uiQuestCreate.generating") : aiSuggestion ? t("uiQuestCreate.regenerate") : t("uiQuestCreate.generate")}
              </Button>
              {aiSuggestion && (
                <Button type="button" variant="ghost" size="sm" onClick={() => { setAiSuggestion(null); setAiSubtasks([]); }}>
                  <X className="h-4 w-4 mr-1" /> {t("uiQuestCreate.dismiss")}
                </Button>
              )}
            </div>
          </Card>

          {/* AI Suggestion Results */}
          {aiSuggestion && (
            <div className="space-y-4">
              {aiSuggestion.microcopy && (
                <p className="text-sm italic text-primary">&ldquo;{aiSuggestion.microcopy}&rdquo;</p>
              )}

              {/* Description suggestion */}
              <Card className="p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-semibold">{t("uiQuestCreate.suggestedDescription")}</h4>
                  <div className="flex gap-1">
                    <Button type="button" size="sm" variant="outline" onClick={acceptDescription}>
                      <Check className="h-3 w-3 mr-1" /> {t("uiQuestCreate.use")}
                    </Button>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground whitespace-pre-wrap max-h-40 overflow-y-auto">
                  {aiSuggestion.description}
                </p>
              </Card>

              {/* Subtasks suggestion */}
              {aiSubtasks.length > 0 && (
                <Card className="p-4 space-y-2">
                  <h4 className="text-sm font-semibold">{t("uiQuestCreate.suggestedSubtasks")}</h4>
                  <p className="text-xs text-muted-foreground">{t("uiQuestCreate.toggleSubtasksToIncludeWhenCreating")}</p>
                  <div className="space-y-1.5">
                    {aiSubtasks.map((s, i) => (
                      <div
                        key={i}
                        className={`flex items-start gap-2 p-2 rounded-md text-sm transition-colors ${
                          s.accepted ? "bg-primary/10" : "bg-muted/50 opacity-60"
                        }`}
                      >
                        <div
                          className={`mt-0.5 h-4 w-4 rounded border flex items-center justify-center shrink-0 cursor-pointer ${s.accepted ? "bg-primary border-primary text-primary-foreground" : "border-border"}`}
                          onClick={() => setAiSubtasks(prev => prev.map((st, idx) => idx === i ? { ...st, accepted: !st.accepted } : st))}
                        >
                          {s.accepted && <Check className="h-3 w-3" />}
                        </div>
                        <div className="flex-1 cursor-pointer" onClick={() => setAiSubtasks(prev => prev.map((st, idx) => idx === i ? { ...st, accepted: !st.accepted } : st))}>
                          <span className="font-medium">{s.title}</span>
                          {s.description && <p className="text-xs text-muted-foreground">{s.description}</p>}
                        </div>
                        <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                          <span className="text-[10px] text-muted-foreground">🌱</span>
                          <Input
                            type="number"
                            min="0"
                            step="0.5"
                            value={s.ctg_reward}
                            onChange={(e) => setAiSubtasks(prev => prev.map((st, idx) => idx === i ? { ...st, ctg_reward: Number(e.target.value) || 0 } : st))}
                            className="h-6 w-14 text-xs px-1 text-center"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              )}

              {/* XP, Budget, Funding */}
              <Card className="p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-semibold">{t("uiQuestCreate.xpBudgetSuggestions")}</h4>
                  <Button type="button" size="sm" variant="outline" onClick={acceptXpAndBudget}>
                    <Check className="h-3 w-3 mr-1" /> {t("uiQuestCreate.apply")}
                  </Button>
                </div>
                <div className="grid grid-cols-3 gap-3 text-sm">
                  <div className="text-center p-2 rounded-md bg-muted/50">
                    <p className="text-xs text-muted-foreground">{t("uiQuestCreate.rewardXp")}</p>
                    <p className="font-bold text-primary">{aiSuggestion.rewardXp}</p>
                  </div>
                  <div className="text-center p-2 rounded-md bg-muted/50">
                    <p className="text-xs text-muted-foreground">{t("uiQuestCreate.suggestedCoinsIncentive")}</p>
                    <p className="font-bold text-primary">{aiSuggestion.creditBudget}</p>
                  </div>
                  <div className="text-center p-2 rounded-md bg-muted/50">
                    <p className="text-xs text-muted-foreground">{t("uiQuestCreate.fundingGoal")}</p>
                    <p className="font-bold text-primary">{aiSuggestion.fundingGoal ?? "—"}</p>
                  </div>
                </div>
              </Card>

              {/* Topics & Territories */}
              <div className="grid grid-cols-2 gap-3">
                {aiSuggestion.suggestedHouses.length > 0 && (
                  <Card className="p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-semibold">{t("uiQuestCreate.topics")}</h4>
                      <Button type="button" size="sm" variant="ghost" className="h-6 text-xs" onClick={acceptHouses}>
                        <Check className="h-3 w-3 mr-1" /> {t("uiQuestCreate.add")}
                      </Button>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {aiSuggestion.suggestedHouses.map(h => (
                        <Badge key={h} variant="secondary" className="text-xs">{h}</Badge>
                      ))}
                    </div>
                  </Card>
                )}
                {aiSuggestion.suggestedTerritories.length > 0 && (
                  <Card className="p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-semibold">{t("uiQuestCreate.territories")}</h4>
                      <Button type="button" size="sm" variant="ghost" className="h-6 text-xs" onClick={acceptTerritories}>
                        <Check className="h-3 w-3 mr-1" /> {t("uiQuestCreate.add")}
                      </Button>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {aiSuggestion.suggestedTerritories.map(t => (
                        <Badge key={t} variant="secondary" className="text-xs">{t}</Badge>
                      ))}
                    </div>
                  </Card>
                )}
              </div>

              {/* Collaborators */}
              {aiSuggestion.suggestedCollaborators.length > 0 && (
                <Card className="p-3 space-y-2">
                  <h4 className="text-xs font-semibold">{t("uiQuestCreate.suggestedCollaboratorProfiles")}</h4>
                  <div className="flex flex-wrap gap-1">
                    {aiSuggestion.suggestedCollaborators.map(c => (
                      <Badge key={c} variant="outline" className="text-xs">{c}</Badge>
                    ))}
                  </div>
                </Card>
              )}
            </div>
          )}

          <div>
            <Label htmlFor="desc">{t("uiQuestCreate.description")}</Label>
            <Textarea id="desc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t("uiQuestCreate.describeWhatThisQuestIsAbout")} className="mt-1" rows={4} />
            <AIWriterButton
              type="rewrite_description"
              context={{ entityType: "quest", title, keywords: aiKeywords }}
              currentText={description}
              onAccept={(text) => setDescription(text)}
              label={t("uiQuestCreate.rewriteDescriptionWithAi")}
              className="mt-1"
            />
          </div>

          <div>
            <Label htmlFor="websiteUrl" className="flex items-center gap-1.5">
              <Globe className="h-3.5 w-3.5" /> {t("uiQuestCreate.linkWebsiteUrl")}
            </Label>
            <Input
              id="websiteUrl"
              type="url"
              value={websiteUrl}
              onChange={(e) => setWebsiteUrl(e.target.value)}
              placeholder="https://…"
              className="mt-1"
            />
            <p className="text-xs text-muted-foreground mt-1">{t("uiQuestCreate.optionalLinkDisplayedOnTheQuest")}</p>
          </div>

          <ImageUpload label={t("uiQuestCreate.coverImage")} currentImageUrl={coverImageUrl} onChange={setCoverImageUrl} aspectRatio="16/9" />

          {/* Needs (inline editor) */}
          <div className="rounded-lg border border-border p-4 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-sm font-semibold flex items-center gap-1.5">
                <Lightbulb className="h-4 w-4 text-primary" /> {t("uiQuestCreate.needs")} <span className="text-muted-foreground font-normal">{t("uiQuestCreate.optional")}</span>
              </label>
              <Button size="sm" variant="default" onClick={openCreateNeed}>
                <Plus className="h-3.5 w-3.5 mr-1" /> {t("uiQuestCreate.addNeed")}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {t("uiQuestCreate.describeWhatThisQuestRequiresSkills")}
            </p>
            {localNeeds.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
                <Lightbulb className="h-6 w-6 mx-auto mb-1 opacity-40" />
                <p>{t("uiQuestCreate.noNeedsAddedYet")}</p>
              </div>
            ) : (
              <div className="space-y-2">
                {localNeeds.map(need => {
                  const cat = NEED_CATEGORIES.find(c => c.value === need.category);
                  const statusColor: Record<string, string> = {
                    OPEN: "bg-primary/10 text-primary border-primary/30",
                    ACTIVE: "bg-amber-500/10 text-amber-700 border-amber-500/30",
                    MET: "bg-green-500/10 text-green-700 border-green-500/30",
                  };
                  return (
                    <div key={need.id} className="rounded-lg border border-border bg-card p-3 flex items-start gap-3">
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-sm">{need.title}</span>
                          <Badge variant="outline" className={`text-xs ${statusColor[need.status] ?? ""}`}>
                            {NEED_STATUSES.find(s => s.value === need.status)?.label ?? need.status}
                          </Badge>
                          {cat && <Badge variant="secondary" className="text-xs">{cat.label}</Badge>}
                        </div>
                        {need.description && <p className="text-xs text-muted-foreground">{need.description}</p>}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => openEditNeed(need)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => deleteLocalNeed(need.id)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Need Create/Edit Dialog */}
          <Dialog open={needDialogOpen} onOpenChange={setNeedDialogOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{editingNeedId ? t("uiQuestCreate.editNeed") : t("uiQuestCreate.addANeed")}</DialogTitle>
                <DialogDescription>{t("uiQuestCreate.describeWhatThisQuestNeedsFrom")}</DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div>
                  <label className="text-sm font-medium mb-1 block">{t("uiQuestCreate.title2")} <span className="text-destructive">*</span></label>
                  <Input value={needForm.title} onChange={e => setNeedForm(f => ({ ...f, title: e.target.value }))} placeholder={t("uiQuestCreate.eGUxDesignerFor2")} />
                </div>
                <div>
                  <label className="text-sm font-medium mb-1 block">{t("uiQuestCreate.description")}</label>
                  <Textarea value={needForm.description} onChange={e => setNeedForm(f => ({ ...f, description: e.target.value }))} placeholder={t("uiQuestCreate.moreDetails")} rows={3} className="resize-none" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-sm font-medium mb-1 block">{t("uiQuestCreate.category")}</label>
                    <Select value={needForm.category} onValueChange={v => setNeedForm(f => ({ ...f, category: v }))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {NEED_CATEGORIES.map(c => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <label className="text-sm font-medium mb-1 block">{t("uiQuestCreate.status")}</label>
                    <Select value={needForm.status} onValueChange={v => setNeedForm(f => ({ ...f, status: v }))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {NEED_STATUSES.map(s => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setNeedDialogOpen(false)}>{t("uiQuestCreate.cancel")}</Button>
                <Button onClick={saveLocalNeed} disabled={!needForm.title.trim()}>
                  {editingNeedId ? t("uiQuestCreate.update") : t("uiQuestCreate.addNeed")}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* Funding Pools — only for PROJECT / ONGOING_MISSION */}
          {(questNature === QuestNature.PROJECT || questNature === ("ONGOING_MISSION" as QuestNature)) && (
            <FundingPoolWizard
              coinsBudget={coinsBudget}
              setCoinsBudget={setCoinsBudget}
              ctgBudget={ctgBudgetVal}
              setCtgBudget={setCtgBudgetVal}
              coinsEnabled={coinsEnabled}
              setCoinsEnabled={setCoinsEnabled}
              ctgEnabled={ctgEnabled}
              setCtgEnabled={setCtgEnabled}
              coinsBalance={coinsBalance}
              ctgBalance={ctgBalance}
              coinEurRate={coinEurRate}
              toEur={toEur}
            />
          )}

          {/* OCU quick-enable toggle — only for PROJECT / ONGOING_MISSION */}
          {(questNature === QuestNature.PROJECT || questNature === ("ONGOING_MISSION" as QuestNature)) && (
            <Card className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold">{t("uiQuestCreate.trackContributionsDistributeValueFairly")}</h3>
                  <p className="text-xs text-muted-foreground mt-1">
                    {t("uiQuestCreate.enableTheOpenContributiveUnitOcu")}
                  </p>
                </div>
                <Switch checked={ocuEnabled} onCheckedChange={(checked) => {
                  setOcuEnabled(checked);
                  // If enabling OCU on a guild quest & guild doesn't have default yet, offer to homogenize
                  if (checked && effectiveGuildId && guild && !(guild as any).ocu_default_enabled) {
                    if (confirm(t("uiQuestCreate.doYouWantToEnableOcu"))) {
                      supabase.from("guilds").update({ ocu_default_enabled: true } as any).eq("id", effectiveGuildId).then(() => {
                        toast({ title: t("uiQuestCreate.ocuDefaultEnabled"), description: t("uiQuestCreate.allFutureGuildQuestsWillHave") });
                      });
                    }
                  }
                }} />
              </div>
              <Label className="text-xs text-muted-foreground">
                {t("uiQuestCreate.enableOcuCanAlsoBeActivated")}
              </Label>
              {(guild as any)?.ocu_default_enabled && (
                <p className="text-xs text-muted-foreground/80 rounded-md bg-muted px-3 py-1.5">
                  {t("uiQuestCreate.ocuIsEnabledByDefaultFor")}
                </p>
              )}
              {ocuEnabled && (
                <p className="text-xs text-primary rounded-md bg-primary/10 px-3 py-2">
                  {t("uiQuestCreate.ocuActiveContributorsWillLogWork")}
                </p>
              )}
            </Card>
          )}

          {(topics ?? []).length > 0 && (
            <>
              <div className="flex items-center gap-2 mb-2">
                <span className="text-sm font-semibold">{t("uiQuestCreate.topics")}</span>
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
                    {f === "all" ? t("uiQuestCreate.all") : f === "topics" ? t("uiQuestCreate.topics") : t("uiQuestCreate.houses")}
                  </Button>
                ))}
              </div>
              <SearchableTagPicker
                label=""
                items={(topics ?? []).filter((topic: any) => {
                  if (topicFilter === "houses") return topic.name?.startsWith("House of");
                  if (topicFilter === "topics") return !topic.name?.startsWith("House of");
                  return true;
                }).map(topic => ({ id: topic.id, name: translateTopicName(topic.name, t) }))}
                selectedIds={selectedTopics}
                onToggle={toggleTopic}
                onSelectAll={() => setSelectedTopics((topics ?? []).filter((t: any) => {
                  if (topicFilter === "houses") return t.name?.startsWith("House of");
                  if (topicFilter === "topics") return !t.name?.startsWith("House of");
                  return true;
                }).map(t => t.id))}
                onClearAll={() => setSelectedTopics([])}
              />
            </>
          )}

          {/* Territories with Create New button */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-semibold">{t("uiQuestCreate.territories")}</span>
              <Button size="sm" variant="outline" onClick={() => setShowTerritoryWizard(true)}>
                <MapPin className="h-3.5 w-3.5 mr-1" /> {t("uiQuestCreate.createNewTerritory")}
              </Button>
            </div>
            {(territories ?? []).length > 0 && (
              <>
                <div className="flex items-center gap-2 mb-2">
                  {(["all", "location", "bioregion"] as const).map(f => (
                    <Button
                      key={f}
                      variant={territoryFilter === f ? "default" : "outline"}
                      size="sm"
                      type="button"
                      className="h-6 text-xs"
                      onClick={() => setTerritoryFilter(f)}
                    >
                      {f === "all" ? t("uiQuestCreate.all") : f === "location" ? t("uiQuestCreate.locations") : t("uiQuestCreate.bioregions")}
                    </Button>
                  ))}
                </div>
                <SearchableTagPicker
                  label=""
                  items={(territories ?? []).filter((t: any) => {
                    if (territoryFilter === "bioregion") return t.level === "BIOREGION";
                    if (territoryFilter === "location") return t.level !== "BIOREGION";
                    return true;
                  }).map(t => ({ id: t.id, name: t.name }))}
                  selectedIds={selectedTerritories}
                  onToggle={toggleTerritory}
                  onSelectAll={() => setSelectedTerritories((territories ?? []).filter((t: any) => {
                    if (territoryFilter === "bioregion") return t.level === "BIOREGION";
                    if (territoryFilter === "location") return t.level !== "BIOREGION";
                    return true;
                  }).map(t => t.id))}
                  onClearAll={() => setSelectedTerritories([])}
                />
              </>
            )}
          </div>
          {showTerritoryWizard && (
            <TerritoryCreateWizard open={showTerritoryWizard} onClose={() => { setShowTerritoryWizard(false); qc.invalidateQueries({ queryKey: ["territories"] }); }} />
          )}

          <div className="flex items-center gap-2">
            <Switch id="draft" checked={isDraft} onCheckedChange={setIsDraft} />
            <Label htmlFor="draft">{t("uiQuestCreate.saveAsDraft")}</Label>
          </div>

          <div className="flex gap-3 pt-2">
            <Button onClick={handleSubmit} disabled={!title.trim() || submitting || isChecking} className="flex-1">
              {submitting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              {isDraft ? t("uiQuestCreate.saveDraft") : t("uiQuestCreate.createQuest")}
            </Button>
            <Button variant="outline" onClick={() => navigate(-1)}>{t("uiQuestCreate.cancel")}</Button>
          </div>
        </div>
      </div>
    </PageShell>
  );
}
