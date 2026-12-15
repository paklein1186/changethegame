import { useTranslation } from "react-i18next";
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { notifyQuestProposal } from "@/lib/broadcastNotifications";
import { notifyQuestFunded } from "@/lib/economyNotifications";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useXpCredits } from "@/hooks/useXpCredits";
import { useToast } from "@/hooks/use-toast";
import { isOwnProposal, proposalDecisionRefusal } from "@/lib/questProposalDecision";
import { needResponseErrorKey, needResponseHref, notifyNeedResponseDecided, questOpenToHelp } from "@/lib/needResponse";
import { Link } from "react-router-dom";
import { escrowErrorText, fundQuestCredits } from "@/lib/questEscrow";
import { calculateCommission, type CommissionRule } from "@/lib/commissionCalc";
import { usePlanLimits } from "@/hooks/usePlanLimits";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ThumbsUp, Send, Plus, Check, X, ArrowUp, TrendingDown, MessageSquare, CreditCard, ExternalLink, Lightbulb } from "lucide-react";
import { CurrencyIcon } from "@/components/CurrencyIcon";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CommentThread } from "@/components/CommentThread";
import { CommentTargetType } from "@/types/enums";
import { formatDistanceToNow } from "date-fns";
import { ProposalEvaluator } from "./ProposalEvaluator";
import { QuestNeedsManager } from "./QuestNeedsManager";
import { NeedSuggestionsPanel } from "@/components/opportunities/NeedSuggestionsPanel";
import { QuestOpportunitiesPreview } from "@/components/opportunities/QuestOpportunitiesPreview";

interface QuestProposalsProps {
  questId: string;
  questOwnerId: string;
  questStatus: string;
  missionBudgetMin?: number | null;
  missionBudgetMax?: number | null;
  paymentType?: string;
  /** Deux ou trois pistes de « qui pourrait aider » sous les besoins, pour ceux qui voient le panneau complet. */
  showOpportunities?: boolean;
}

export function QuestProposals({
  questId, questOwnerId, questStatus,
  missionBudgetMin, missionBudgetMax, paymentType, showOpportunities = false,
}: QuestProposalsProps) {
  const { t } = useTranslation();
  const currentUser = useCurrentUser();
  const { toast } = useToast();
  const qc = useQueryClient();
  const { claimReward } = useXpCredits();
  const { plan } = usePlanLimits();
  const isOwner = currentUser.id === questOwnerId;

  // Commission rules for payout estimates
  const { data: commissionRules = [] } = useQuery({
    queryKey: ["commission-rules"],
    queryFn: async () => {
      const { data } = await supabase
        .from("commission_rules" as any)
        .select("*")
        .eq("is_active", true)
        .order("sort_order") as any;
      return (data ?? []) as CommissionRule[];
    },
  });

  // Proposals
  const { data: proposals = [] } = useQuery({
    queryKey: ["quest-proposals", questId],
    queryFn: async () => {
      const { data } = await supabase
        .from("quest_proposals" as any)
        .select("*")
        .eq("quest_id", questId)
        .order("upvotes_count", { ascending: false }) as any;
      return data ?? [];
    },
  });

  // My upvotes
  const { data: myUpvotes = [] } = useQuery({
    queryKey: ["my-proposal-upvotes", questId, currentUser.id],
    queryFn: async () => {
      if (!currentUser.id) return [];
      const { data } = await supabase
        .from("quest_proposal_upvotes" as any)
        .select("proposal_id")
        .eq("user_id", currentUser.id) as any;
      return (data ?? []).map((u: any) => u.proposal_id);
    },
    enabled: !!currentUser.id,
  });

  // Campaigns
  const { data: campaigns = [] } = useQuery({
    queryKey: ["quest-campaigns", questId],
    queryFn: async () => {
      const { data } = await supabase
        .from("quest_campaigns" as any)
        .select("*")
        .eq("quest_id", questId)
        .order("created_at", { ascending: false }) as any;
      return data ?? [];
    },
  });

  // Funding entries (linked to campaigns or legacy)
  const { data: funding = [] } = useQuery({
    queryKey: ["quest-funding", questId],
    queryFn: async () => {
      const { data } = await supabase
        .from("quest_funding" as any)
        .select("*")
        .eq("quest_id", questId)
        .eq("status", "PAID")
        .order("created_at", { ascending: false }) as any;
      return data ?? [];
    },
  });

  // Funder profiles
  const funderIds = [...new Set((funding as any[]).map((f: any) => f.funder_user_id).filter(Boolean))];
  const { data: funderProfiles = [] } = useQuery({
    queryKey: ["funder-profiles", funderIds.join(",")],
    queryFn: async () => {
      if (!funderIds.length) return [];
      const { data } = await supabase.from("profiles_public").select("user_id, name, avatar_url").in("user_id", funderIds);
      return data ?? [];
    },
    enabled: funderIds.length > 0,
  });
  const funderMap = Object.fromEntries(funderProfiles.map((p: any) => [p.user_id, p]));

  // Proposer profiles
  const proposerIds = proposals.filter((p: any) => p.proposer_type === "USER").map((p: any) => p.proposer_id);
  const { data: proposerProfiles = [] } = useQuery({
    queryKey: ["proposer-profiles", proposerIds.join(",")],
    queryFn: async () => {
      if (!proposerIds.length) return [];
      const { data } = await supabase.from("profiles_public").select("user_id, name, avatar_url").in("user_id", proposerIds);
      return data ?? [];
    },
    enabled: proposerIds.length > 0,
  });

  const profileMap = Object.fromEntries(proposerProfiles.map((p: any) => [p.user_id, p]));

  // Quest needs for linking contributions
  const { data: questNeeds = [] } = useQuery({
    queryKey: ["quest-needs", questId],
    queryFn: async () => {
      const { data } = await supabase
        .from("quest_needs" as any)
        .select("id, title, status")
        .eq("quest_id", questId)
        .in("status", ["open", "in_progress", "OPEN", "ACTIVE", "IN_PROGRESS"])
        .order("created_at", { ascending: false }) as any;
      return data ?? [];
    },
  });

  // ── Submit Proposal ─────────────────────────────────────
  const [expandedComments, setExpandedComments] = useState<string | null>(null);
  const [propOpen, setPropOpen] = useState(false);
  const [propTitle, setPropTitle] = useState("");
  const [propDesc, setPropDesc] = useState("");
  const [propCredits, setPropCredits] = useState("");
  const [propCurrency, setPropCurrency] = useState<"CREDITS" | "FIAT" | "BOTH">("CREDITS");
  const [propFiatAmount, setPropFiatAmount] = useState("");
  const [propNeedId, setPropNeedId] = useState<string>("");

  const submitProposal = async () => {
    if (!propTitle.trim() || !currentUser.id) return;
    const { data: proposal } = await (supabase.from("quest_proposals" as any) as any).insert({
      quest_id: questId,
      proposer_type: "USER",
      proposer_id: currentUser.id,
      title: propTitle.trim(),
      description: propDesc.trim() || null,
      requested_credits: propCurrency !== "FIAT" ? (Number(propCredits) || 0) : 0,
      requested_fiat: propCurrency !== "CREDITS" ? (Number(propFiatAmount) || 0) : 0,
      requested_currency: propCurrency,
      need_id: propNeedId && propNeedId !== "none" ? propNeedId : null,
      status: "PENDING",
    }).select("id").maybeSingle();

    // XP : la base relit la proposition et fixe le montant.
    await claimReward("proposal_submitted", proposal?.id, false);

    // La personne qui a créé la quête : la base relit la proposition.
    if (proposal?.id) notifyQuestProposal(proposal.id);

    qc.invalidateQueries({ queryKey: ["quest-proposals", questId] });
    setPropOpen(false); setPropTitle(""); setPropDesc(""); setPropCredits(""); setPropCurrency("CREDITS"); setPropFiatAmount(""); setPropNeedId("");
    toast({ title: t("uiQuestProposals.contributionSubmitted3Xp") });
  };

  // ── Upvote toggle ─────────────────────────────────────
  const toggleUpvote = async (proposalId: string) => {
    if (!currentUser.id) return;
    const hasUpvoted = myUpvotes.includes(proposalId);
    if (hasUpvoted) {
      await (supabase.from("quest_proposal_upvotes" as any) as any)
        .delete().eq("proposal_id", proposalId).eq("user_id", currentUser.id);
      await (supabase.from("quest_proposals" as any) as any)
        .update({ upvotes_count: Math.max(0, (proposals.find((p: any) => p.id === proposalId)?.upvotes_count ?? 1) - 1) })
        .eq("id", proposalId);
    } else {
      await (supabase.from("quest_proposal_upvotes" as any) as any)
        .insert({ proposal_id: proposalId, user_id: currentUser.id });
      await (supabase.from("quest_proposals" as any) as any)
        .update({ upvotes_count: (proposals.find((p: any) => p.id === proposalId)?.upvotes_count ?? 0) + 1 })
        .eq("id", proposalId);
    }
    qc.invalidateQueries({ queryKey: ["quest-proposals", questId] });
    qc.invalidateQueries({ queryKey: ["my-proposal-upvotes", questId] });
  };

  // ── Accept / decline proposal ─────────────────────────
  // Une seule fonction de la base (decide_quest_proposal), la même que pour les sites partenaires : statut, crédits
  // demandés (pris sur le séquestre de la quête), XP et notification d'un bloc. Les euros demandés se règlent à part
  // (la personne en est prévenue). Refus connus : sa propre proposition, séquestre insuffisant (src/lib/questProposalDecision.ts).
  const decideProposal = async (proposal: any, decision: "accept" | "reject") => {
    const { data, error } = await (supabase.rpc as any)("decide_quest_proposal", {
      p_proposal_id: proposal.id, p_decision: decision,
    });
    qc.invalidateQueries({ queryKey: ["quest-proposals", questId] });
    if (error) {
      const refusal = proposalDecisionRefusal(error.message);
      // Refus de la boucle du besoin (invitations en attente, répartition, échange découverte exigé).
      const loopRefusal = refusal ? null : needResponseErrorKey(error.message);
      toast({
        title: t("uiQuestProposals.actionImpossible"),
        description: refusal ? t("uiQuestProposals." + refusal) : loopRefusal ? t(`needResponse.errors.${loopRefusal}`) : error.message,
        variant: "destructive",
      });
      return;
    }
    qc.invalidateQueries({ queryKey: ["quest", questId] });
    if (proposal.need_id) notifyNeedResponseDecided(proposal.id);
    if (decision === "reject") { toast({ title: t("uiQuestProposals.proposalDeclined") }); return; }
    const credits = Number((data as any)?.credits_granted ?? 0);
    const fiat = Number((data as any)?.fiat_to_follow ?? 0);
    toast({
      title: t("uiQuestProposals.proposalAccepted"),
      description: [
        credits > 0 ? t("uiQuestProposals.creditsPaidFromEscrow", { credits }) : "",
        fiat > 0 ? t("uiQuestProposals.fiatToSettle", { amount: fiat }) : "",
      ].filter(Boolean).join(" ") || undefined,
    });
  };
  const acceptProposal = (proposal: any) => decideProposal(proposal, "accept");
  const declineProposal = (proposal: any) => decideProposal(proposal, "reject");

  // ── Fund quest ────────────────────────────────────────
  // Une seule fonction de la base (fund_quest_credits) : débit réel du solde, transaction, financement, somme levée
  // par la campagne et séquestre de la quête d'un bloc. La même demande est rejouée tant qu'elle n'a pas abouti :
  // un nouvel essai après une coupure ne débite pas deux fois.
  const [fundAmount, setFundAmount] = useState("");
  const [fundingInFlight, setFundingInFlight] = useState(false);
  const fundRequestIds = useRef<Record<string, string>>({});

  const fundQuest = async (amount: number, campaign: any) => {
    if (!currentUser.id || !campaign?.id || !Number.isInteger(amount) || amount <= 0 || fundingInFlight) return;
    const requestKey = `${campaign.id}:${amount}`;
    const requestId = (fundRequestIds.current[requestKey] ??= crypto.randomUUID());
    setFundingInFlight(true);
    const { data: funded, error } = await fundQuestCredits({ questId, campaignId: campaign.id, amount, requestId });
    setFundingInFlight(false);
    if (error !== null) {
      toast({ title: escrowErrorText(t, error), variant: "destructive" });
      return;
    }
    delete fundRequestIds.current[requestKey];
    if (funded.already_done) {
      qc.invalidateQueries({ queryKey: ["quest-funding", questId] });
      return;
    }

    // Fetch quest title for activity log
    const { data: questRow } = await supabase.from("quests").select("title").eq("id", questId).maybeSingle();

    // Log activity
    await supabase.from("activity_log").insert({
      actor_user_id: currentUser.id,
      action_type: "quest_funded",
      target_type: "quest",
      target_id: questId,
      target_name: questRow?.title ?? "Quest",
      metadata: { amount },
    });

    // La créatrice de la quête : la base vérifie le financement et la dépense de crédits.
    notifyQuestFunded(funded.funding_id);

    qc.invalidateQueries({ queryKey: ["quest-funding", questId] });
    qc.invalidateQueries({ queryKey: ["quest-campaigns", questId] });
    qc.invalidateQueries({ queryKey: ["quest", questId] });
    qc.invalidateQueries({ queryKey: ["profile-data"] });
    qc.invalidateQueries({ queryKey: ["plan-limits"] });
    setFundAmount("");
    toast({ title: t("questEscrow.funded", { amount }) });
  };

  // ── Sort proposals ────────────────────────────────────
  const sorted = [...proposals].sort((a: any, b: any) => {
    const order = { ACCEPTED: 0, PENDING: 1, REJECTED: 2, WITHDRAWN: 3 };
    const diff = (order[a.status as keyof typeof order] ?? 9) - (order[b.status as keyof typeof order] ?? 9);
    if (diff !== 0) return diff;
    return (b.upvotes_count ?? 0) - (a.upvotes_count ?? 0);
  });

  // Une quête active reçoit aussi des contributions (décision de PA du 2026-12-15, comme le moteur de rapprochement).
  const canSubmitProposal = currentUser.id && questOpenToHelp(questStatus);
  const pendingProposals = proposals.filter((p: any) => p.status === "PENDING");

  return (
    <div className="space-y-6">
      {/* ── Quest Needs ────────────────────────────────── */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-3">
        <h3 className="font-display font-semibold flex items-center gap-2 text-sm">
          <Lightbulb className="h-4 w-4 text-primary" /> {t("uiQuestProposals.whatThisQuestNeeds")}
        </h3>
        {/* Les besoins supposés par le moteur, que l'équipe confirme ou écarte ici, à côté de « Qui pourrait aider » */}
        <NeedSuggestionsPanel questId={questId} />
        <QuestNeedsManager questId={questId} questOwnerId={questOwnerId} />
        {showOpportunities && <QuestOpportunitiesPreview questId={questId} />}
      </div>

      {/* ── Funding Campaigns ──────────────────────────── */}
      {(campaigns as any[]).length > 0 ? (
        <div className="space-y-3">
          <h3 className="font-display font-semibold flex items-center gap-2">
            <CurrencyIcon currency="coins" className="h-4 w-4" /> {t("uiQuestProposals.fundingCampaigns")}
          </h3>
          {(campaigns as any[]).map((campaign: any) => {
            const pct = campaign.goal_amount > 0 ? Math.min(100, Math.round((campaign.raised_amount / campaign.goal_amount) * 100)) : 0;
            const isActive = campaign.status === "ACTIVE";
            const unit = campaign.type === "FIAT" ? (campaign.currency || "€") : "🟩 Tokens";
            return (
              <div key={campaign.id} className={`rounded-xl border bg-card p-5 ${campaign.status === "CANCELLED" ? "border-destructive/30 opacity-70" : "border-border"}`}>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm">{campaign.title || t("uiQuestProposals.untitledCampaign")}</span>
                    <Badge variant="outline" className={`text-xs ${campaign.status === "ACTIVE" ? "bg-green-500/10 text-green-700 border-green-500/30" : campaign.status === "COMPLETED" ? "bg-blue-500/10 text-blue-700 border-blue-500/30" : "bg-orange-500/10 text-orange-700 border-orange-500/30"}`}>
                      {campaign.status}
                    </Badge>
                    <Badge variant="secondary" className="text-xs">{campaign.type === "FIAT" ? `Fiat (${campaign.currency || "€"})` : "🟩 $CTG"}</Badge>
                  </div>
                  <span className="text-lg font-bold text-primary">
                    {campaign.raised_amount} / {campaign.goal_amount} {unit}
                  </span>
                </div>
                {campaign.goal_amount > 0 && (
                  <div className="space-y-1 mb-3">
                    <Progress value={pct} className="h-2.5" />
                    <p className="text-xs text-muted-foreground text-right">{pct}{t("uiQuestProposals.funded")}</p>
                  </div>
                )}
                {/* Contribute button (only for active credit campaigns) */}
                {isActive && currentUser.id && campaign.type === "CREDITS" && (
                  <Dialog>
                    <DialogTrigger asChild>
                      <Button size="sm" variant="outline"><Plus className="h-3.5 w-3.5 mr-1" /> {t("uiQuestProposals.contribute")}</Button>
                    </DialogTrigger>
                    <DialogContent>
                      <DialogHeader><DialogTitle>{t("questEscrow.contributeTitle", { title: campaign.title || t("uiQuestProposals.untitledCampaign") })}</DialogTitle></DialogHeader>
                      <div className="space-y-4 mt-2">
                        <p className="text-xs text-muted-foreground">{t("questEscrow.contributeHint")}</p>
                        <div className="flex gap-2">
                          {[5, 10, 20, 50].map(v => (
                            <Button key={v} variant="outline" size="sm" onClick={() => setFundAmount(String(v))}>{v}</Button>
                          ))}
                        </div>
                        <Input type="number" placeholder={t("uiQuestProposals.customAmount")} value={fundAmount} onChange={e => setFundAmount(e.target.value)} min={1} step={1} />
                        <Button onClick={() => fundQuest(Number(fundAmount) || 0, campaign)} disabled={fundingInFlight || !Number.isInteger(Number(fundAmount)) || Number(fundAmount) <= 0} className="w-full">
                          <CurrencyIcon currency="credits" className="h-4 w-4 mr-1" /> {t("questEscrow.contributeButton", { amount: Number(fundAmount) || 0 })}
                        </Button>
                      </div>
                    </DialogContent>
                  </Dialog>
                )}
                {isActive && campaign.type === "FIAT" && (
                  <p className="text-xs text-muted-foreground mt-2 italic">{t("uiQuestProposals.fiatContributionsAreProcessedViaStripe")}</p>
                )}
              </div>
            );
          })}
        </div>
      ) : null}

      {/* ── Proposals list ────────────────────────────── */}
      <div className="flex items-center justify-between">
        <h3 className="font-display font-semibold flex items-center gap-2">
          <Send className="h-4 w-4" /> {t("uiQuestProposals.contributions")}{proposals.length})
        </h3>
        {canSubmitProposal && (
          <Dialog open={propOpen} onOpenChange={setPropOpen}>
            <DialogTrigger asChild>
              <Button size="sm"><Plus className="h-3.5 w-3.5 mr-1" /> {t("uiQuestProposals.submitContribution")}</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>{t("uiQuestProposals.submitAContribution")}</DialogTitle></DialogHeader>
              <div className="space-y-4 mt-2">
                <div>
                  <label className="text-sm font-medium mb-1 block">{t("uiQuestProposals.title")}</label>
                  <Input value={propTitle} onChange={e => setPropTitle(e.target.value)} maxLength={120} placeholder={t("uiQuestProposals.whatYouProposeToDo")} />
                </div>
                <div>
                  <label className="text-sm font-medium mb-1 block">{t("uiQuestProposals.description")}</label>
                  <Textarea value={propDesc} onChange={e => setPropDesc(e.target.value)} maxLength={1000} className="resize-none min-h-[80px]" placeholder={t("uiQuestProposals.explainYourApproach")} />
                </div>
                {questNeeds.length > 0 && (
                  <div>
                    <label className="text-sm font-medium mb-1 block">{t("uiQuestProposals.linkedNeed")}</label>
                    <Select value={propNeedId} onValueChange={setPropNeedId}>
                      <SelectTrigger><SelectValue placeholder={t("uiQuestProposals.optionalSelectANeed")} /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">{t("uiQuestProposals.none")}</SelectItem>
                        {questNeeds.map((n: any) => (
                          <SelectItem key={n.id} value={n.id}>{n.title}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground mt-1">{t("uiQuestProposals.linkYourContributionToASpecific")}</p>
                  </div>
                )}
                <div>
                  <label className="text-sm font-medium mb-1 block">{t("uiQuestProposals.paymentCurrency")}</label>
                  <Select value={propCurrency} onValueChange={(v) => setPropCurrency(v as "CREDITS" | "FIAT" | "BOTH")}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="CREDITS">{t("uiQuestProposals.ctgOnly")}</SelectItem>
                      <SelectItem value="FIAT">{t("uiQuestProposals.fiatOnly")}</SelectItem>
                      <SelectItem value="BOTH">{t("uiQuestProposals.ctgFiat")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {propCurrency !== "FIAT" && (
                  <div>
                    <label className="text-sm font-medium mb-1 block">{t("uiQuestProposals.requestedCredits")}</label>
                    <Input type="number" value={propCredits} onChange={e => setPropCredits(e.target.value)} min={0} placeholder="0" />
                    <p className="text-xs text-muted-foreground mt-1">{t("uiQuestProposals.creditsFromTheQuestPot")}</p>
                  </div>
                )}
                {propCurrency !== "CREDITS" && (
                  <div>
                    <label className="text-sm font-medium mb-1 block">{t("uiQuestProposals.requestedAmount")}</label>
                    <Input type="number" value={propFiatAmount} onChange={e => setPropFiatAmount(e.target.value)} min={0} placeholder="0" />
                    <p className="text-xs text-muted-foreground mt-1">{t("uiQuestProposals.paymentLinkWillBeActivatedUpon")}</p>
                  </div>
                )}
                <Button onClick={submitProposal} disabled={!propTitle.trim()} className="w-full">
                  <Send className="h-4 w-4 mr-1" /> {t("uiQuestProposals.submitContribution")}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        )}
      </div>

      {sorted.length === 0 && <p className="text-muted-foreground text-sm">{t("uiQuestProposals.noProposalsYet")}</p>}

      {/* AI Evaluator – only visible to quest owner */}
      {isOwner && pendingProposals.length > 0 && (
        <ProposalEvaluator
          questId={questId}
          proposalTitles={Object.fromEntries(proposals.map((p: any) => [p.id, p.title]))}
        />
      )}

      <div className="space-y-3">
        {sorted.map((proposal: any) => {
          const profile = profileMap[proposal.proposer_id];
          const hasUpvoted = myUpvotes.includes(proposal.id);
          const isPending = proposal.status === "PENDING";
          const statusColor = proposal.status === "ACCEPTED" ? "bg-emerald-500/10 text-emerald-600" :
            proposal.status === "REJECTED" ? "bg-destructive/10 text-destructive" :
            proposal.status === "WITHDRAWN" ? "bg-muted text-muted-foreground" : "";

          return (
            <div key={proposal.id} className={`rounded-lg border bg-card p-4 ${proposal.status === "ACCEPTED" ? "border-emerald-500/30" : "border-border"}`}>
              <div className="flex items-start gap-3">
                <Avatar className="h-8 w-8">
                  <AvatarImage src={profile?.avatar_url} />
                  <AvatarFallback>{profile?.name?.[0] || "?"}</AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-sm">{profile?.name || t("uiQuestProposals.user")}</span>
                    <Badge variant={isPending ? "outline" : "secondary"} className={statusColor}>
                      {proposal.status}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {formatDistanceToNow(new Date(proposal.created_at), { addSuffix: true })}
                    </span>
                  </div>
                  <h4 className="font-semibold mt-1">{proposal.title}</h4>
                  {proposal.need_id && (
                    <Link to={needResponseHref(proposal.id)} className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                      {t("needResponse.openRecord")} <ExternalLink className="h-3 w-3" />
                    </Link>
                  )}
                  {proposal.description && <p className="text-sm text-muted-foreground mt-1 line-clamp-3">{proposal.description}</p>}
                  <div className="flex items-center gap-3 mt-2 flex-wrap">
                    {proposal.requested_credits > 0 && (
                      <Badge variant="secondary" className="text-xs">
                        <CurrencyIcon currency="credits" className="h-3 w-3 mr-1" /> {proposal.requested_credits} {t("uiQuestProposals.credits")}
                      </Badge>
                    )}
                    {(proposal.requested_fiat > 0) && (
                      <Badge variant="secondary" className="text-xs">
                        <CreditCard className="h-3 w-3 mr-1" /> €{proposal.requested_fiat}
                      </Badge>
                    )}
                    {proposal.requested_currency && (
                      <Badge variant="outline" className="text-[10px] capitalize">
                        {{ CREDITS: "$CTG tokens", FIAT: "Coins (€)", BOTH: "$CTG + Fiat" }[proposal.requested_currency as string] ?? proposal.requested_currency}
                      </Badge>
                    )}
                    {/* Payment link — only active when accepted and fiat requested */}
                    {proposal.status === "ACCEPTED" && proposal.requested_fiat > 0 && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs text-primary"
                        onClick={() => {
                          toast({ title: t("uiQuestProposals.paymentLink"), description: `Fiat payment of €${proposal.requested_fiat} has been validated by the quest admin.` });
                        }}
                      >
                        <ExternalLink className="h-3 w-3 mr-1" /> {t("uiQuestProposals.paymentLink2")}
                      </Button>
                    )}
                    {proposal.status === "PENDING" && proposal.requested_fiat > 0 && (
                      <span className="text-[10px] text-muted-foreground italic">{t("uiQuestProposals.paymentLinkActivatesOnApproval")}</span>
                    )}
                    <Button
                      variant={hasUpvoted ? "default" : "ghost"}
                      size="sm"
                      className="h-7 text-xs"
                      onClick={() => toggleUpvote(proposal.id)}
                      disabled={!currentUser.id}
                    >
                      <ArrowUp className="h-3.5 w-3.5 mr-0.5" /> {proposal.upvotes_count}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs text-muted-foreground hover:text-primary"
                      onClick={() => setExpandedComments(expandedComments === proposal.id ? null : proposal.id)}
                    >
                      <MessageSquare className="h-3.5 w-3.5 mr-0.5" /> {t("uiQuestProposals.discuss")}
                    </Button>
                  </div>
                </div>
                {isOwner && isPending && (
                  <div className="flex gap-1 shrink-0">
                    {!isOwnProposal(proposal, currentUser.id) && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 text-emerald-600 hover:bg-emerald-500/10"
                        onClick={() => acceptProposal(proposal)}
                        title={t("uiQuestProposals.acceptProposal")}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-destructive hover:bg-destructive/10"
                      onClick={() => declineProposal(proposal)}
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )}
              </div>
              {expandedComments === proposal.id && (
                <div className="mt-3 pt-3 border-t border-border">
                  <CommentThread targetType={CommentTargetType.QUEST_PROPOSAL} targetId={proposal.id} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
