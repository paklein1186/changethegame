import { useTranslation } from "react-i18next";
import { personName } from "@/lib/deletedAccount";
import { useQuestContributions, useLogContribution } from "@/hooks/useContributionLog";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  CheckCircle2, FileText, Shield, Star, Plus, ChevronDown, ChevronUp, Zap, Award, BookOpen, Paperclip
} from "lucide-react";
import { useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { ValuePieChart } from "./ValuePieChart";
import { LogContributionDialog } from "@/components/ocu/LogContributionDialog";

// ── Contribution type enum (matches DB enum) ──
type ContributionTypeEnum =
  | "TIME" | "EXPENSES" | "SUPPLIES" | "EQUIPMENT" | "FACILITIES"
  | "SALES" | "ROYALTY" | "FINDERS_FEE" | "OTHER";

const CONTRIBUTION_TYPES = [
  { value: "TIME" as const, key: "TIME", icon: "⏱" },
  { value: "EXPENSES" as const, key: "EXPENSES", icon: "💸" },
  { value: "SUPPLIES" as const, key: "SUPPLIES", icon: "🗂" },
  { value: "EQUIPMENT" as const, key: "EQUIPMENT", icon: "🚛" },
  { value: "FACILITIES" as const, key: "FACILITIES", icon: "🏢" },
  { value: "SALES" as const, key: "SALES", icon: "💰" },
  { value: "ROYALTY" as const, key: "ROYALTY", icon: "🎤" },
  { value: "FINDERS_FEE" as const, key: "FINDERS_FEE", icon: "👁" },
  { value: "OTHER" as const, key: "OTHER", icon: "🌂" },
] as const;

// Legacy type labels for display of old contributions
const LEGACY_TYPE_LABELS: Record<string, { key: string; icon: typeof FileText; color: string }> = {
  subtask_completed: { key: "subtask_completed", icon: CheckCircle2, color: "text-success-foreground" },
  quest_completed: { key: "quest_completed", icon: Award, color: "text-primary" },
  proposal_accepted: { key: "proposal_accepted", icon: Star, color: "text-warning-foreground" },
  review_given: { key: "review_given", icon: BookOpen, color: "text-blue-500" },
  documentation: { key: "documentation", icon: FileText, color: "text-indigo-500" },
  mentorship: { key: "mentorship", icon: Shield, color: "text-purple-500" },
  governance_vote: { key: "governance_vote", icon: Zap, color: "text-orange-500" },
  ecological_annotation: { key: "ecological_annotation", icon: Star, color: "text-success-foreground" },
  insight: { key: "insight", icon: Zap, color: "text-cyan-500" },
  debugging: { key: "debugging", icon: FileText, color: "text-destructive" },
  other: { key: "other", icon: FileText, color: "text-muted-foreground" },
};

interface Props {
  questId: string;
  questOwnerId: string;
  guildId?: string | null;
  territoryId?: string | null;
  valuePieCalculated?: boolean;
  isCoHost?: boolean;
  isGuildAdmin?: boolean;
}

// ── Type badge & summary line components ──
function ContributionTypeBadge({ type }: { type: string }) {
  const { t } = useTranslation();
  const cfg = CONTRIBUTION_TYPES.find((c) => c.value === type);
  if (cfg) {
    return (
      <Badge variant="outline" className="text-[11px] gap-1">
        {cfg.icon} {t(`contributionLog.types.${cfg.key}.label`)}
      </Badge>
    );
  }
  const legacy = LEGACY_TYPE_LABELS[type] ?? LEGACY_TYPE_LABELS.other;
  const LIcon = legacy.icon;
  return (
    <Badge variant="outline" className={`text-[11px] gap-0.5 ${legacy.color}`}>
      <LIcon className="h-2.5 w-2.5" />
      {t(`contributionLog.legacyTypes.${legacy.key}`)}
    </Badge>
  );
}

function ContributionSummaryLine({ log }: { log: any }) {
  const { t } = useTranslation();
  const input = log.fmv_input as any;
  const dash = t("contributionLog.summaryLine.dash");
  if (!input) {
    if (log.half_days > 0) return <>{t("contributionLog.summaryLine.halfDays", { count: log.half_days })}</>;
    if (log.hours_logged > 0) return <>{t("contributionLog.summaryLine.hoursLogged", { hours: log.hours_logged })}</>;
    return null;
  }
  switch (log.contribution_type) {
    case "TIME":
      return <>{t("contributionLog.summaryLine.halfDays", { count: input.half_days })} · {input.difficulty ?? t("contributionLog.summaryLine.difficultyFallback")}</>;
    case "EXPENSES":
    case "SUPPLIES":
    case "ROYALTY":
    case "OTHER":
      return <>€{Number(input.amount_eur || 0).toFixed(2)} · {input.description || dash}</>;
    case "EQUIPMENT":
    case "FACILITIES":
      return <>€{Number(input.amount_eur || 0).toFixed(2)} · {input.period_days}d · {input.description || dash}</>;
    case "SALES":
      return <>{t("contributionLog.summaryLine.dealCommission", { value: Number(input.deal_value_eur || 0).toFixed(2), pct: input.commission_pct })}</>;
    case "FINDERS_FEE":
      return <>{t("contributionLog.summaryLine.dealFindersFee", { value: Number(input.deal_value_eur || 0).toFixed(2), pct: input.finders_pct })}</>;
    default:
      return null;
  }
}

export function ContributionLogPanel({
  questId,
  questOwnerId,
  guildId,
  territoryId,
  valuePieCalculated = false,
  isCoHost = false,
  isGuildAdmin = false,
}: Props) {
  const { t } = useTranslation();
  const currentUser = useCurrentUser();
  const { data: contributions = [], isLoading } = useQuestContributions(questId);
  const { verifyContribution } = useLogContribution();

  const [expanded, setExpanded] = useState(true);
  const [showOCUModal, setShowOCUModal] = useState(false);

  const isOwner = currentUser.id === questOwnerId;
  const canVerify = isOwner || isCoHost || isGuildAdmin;

  // Aggregate stats
  const totalXp = contributions.reduce((s, c) => s + c.xp_earned, 0);
  const totalWeightedUnits = contributions.reduce((s, c) => s + (Number((c as any).weighted_units) || 0), 0);
  const uniqueContributors = new Set(contributions.map((c) => c.user_id)).size;

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => setExpanded(!expanded)}
          className="flex items-center gap-2 font-display font-semibold text-sm hover:text-primary transition-colors"
        >
          {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          {t("questWork.contributions")}
          <Badge variant="secondary" className="text-xs">{contributions.length}</Badge>
        </button>
        <div className="flex gap-1.5">
          {currentUser.id && !valuePieCalculated && (
            <Button variant="outline" size="sm" className="h-7 text-xs gap-1" onClick={() => setShowOCUModal(true)}>
              <Plus className="h-3 w-3" /> {t("contributionLog.logContribution")}
            </Button>
          )}
        </div>
      </div>

      {expanded && (
        <>
          {/* Summary Stats */}
          {contributions.length > 0 && (
            <div className="grid grid-cols-4 gap-2 text-center">
              <div className="rounded-md bg-muted/50 p-2">
                <p className="text-lg font-bold text-primary">{uniqueContributors}</p>
                <p className="text-[11px] text-muted-foreground">{t("contributionLog.stats.contributors")}</p>
              </div>
              <div className="rounded-md bg-muted/50 p-2">
                <p className="text-lg font-bold text-primary">{contributions.length}</p>
                <p className="text-[11px] text-muted-foreground">{t("contributionLog.stats.contributions")}</p>
              </div>
              <div className="rounded-md bg-muted/50 p-2">
                <p className="text-lg font-bold text-primary">{totalXp}</p>
                <p className="text-[11px] text-muted-foreground">{t("contributionLog.stats.xpEarned")}</p>
              </div>
              <div className="rounded-md bg-success/5 p-2">
                <p className="text-lg font-bold text-success-foreground">{totalWeightedUnits}</p>
                <p className="text-[11px] text-muted-foreground">{t("contributionLog.stats.weightedUnits")}</p>
              </div>
            </div>
          )}

          {/* ═══ Contribution List ═══ */}
          {isLoading ? (
            <p className="text-sm text-muted-foreground">{t("contributionLog.loading")}</p>
          ) : contributions.length === 0 ? (
            <p className="text-sm text-muted-foreground italic">{t("contributionLog.noneYet")}</p>
          ) : (
            <ScrollArea className="max-h-[400px]">
              <div className="space-y-1.5">
                {contributions.map((c) => {
                  const wu = Number((c as any).weighted_units) || 0;
                  const fmv = Number((c as any).fmv_value) || 0;
                  const evUrl = (c as any).evidence_url;
                  return (
                    <div key={c.id} className="flex items-start gap-2 rounded-md border border-border bg-card p-2 group">
                      <Avatar className="h-7 w-7 mt-0.5">
                        <AvatarImage src={c.profile?.avatar_url ?? undefined} />
                        <AvatarFallback className="text-[11px]">{c.profile?.name?.[0] ?? "?"}</AvatarFallback>
                      </Avatar>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-medium truncate">{personName(c.profile, t)}</span>
                          <ContributionTypeBadge type={c.contribution_type} />
                          {c.status === "verified" && (
                            <Badge className="bg-success/10 text-success-foreground border-0 text-[11px]">{t("contributionLog.verified")}</Badge>
                          )}
                          {c.status === "logged" && (Date.now() - new Date(c.created_at).getTime()) / 86400000 >= 14 && (
                            <Badge variant="outline" className="text-warning-foreground border-warning text-[11px]">{t("contributionLog.autoVerifiedSoon")}</Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground truncate">{c.title}</p>
                        <div className="flex items-center gap-2 mt-0.5 flex-wrap text-[11px] text-muted-foreground">
                          <ContributionSummaryLine log={c} />
                          {fmv > 0 && (
                            <span className="font-medium text-primary">{t("contributionLog.fmvLabel", { amount: fmv.toFixed(2) })}</span>
                          )}
                          {wu > 0 && (
                            <span className="text-success-foreground font-medium">{t("contributionLog.wuSuffix", { wu })}</span>
                          )}
                          {c.xp_earned > 0 && (
                            <span className="text-primary font-medium">{t("contributionLog.xpSuffix", { xp: c.xp_earned })}</span>
                          )}
                          {evUrl && (
                            <a
                              href={evUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-primary hover:underline flex items-center gap-0.5"
                            >
                              <Paperclip className="h-2.5 w-2.5" /> {t("contributionLog.evidence")}
                            </a>
                          )}
                          <span>
                            {formatDistanceToNow(new Date(c.created_at), { addSuffix: true })}
                          </span>
                        </div>
                      </div>
                      {canVerify && c.status === "logged" && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 text-[11px] opacity-0 group-hover:opacity-100"
                          onClick={() => verifyContribution(c.id)}
                        >
                          {t("contributionLog.verify")}
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            </ScrollArea>
          )}

          {/* Value Pie */}
          <ValuePieChart questId={questId} />

          <p className="text-[11px] text-muted-foreground">
            {t("contributionLog.footerNote")}
          </p>
        </>
      )}

      {/* OCU Log Contribution Modal */}
      <LogContributionDialog
        open={showOCUModal}
        onOpenChange={setShowOCUModal}
        questId={questId}
        guildId={guildId}
        territoryId={territoryId}
      />
    </div>
  );
}
