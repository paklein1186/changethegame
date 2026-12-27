import { useTranslation } from "react-i18next";
import { Shield } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { TrustSummary } from "@/hooks/useTrustSummary";

interface TrustSummaryBadgeProps {
  summary: TrustSummary | undefined;
  /** compact = mini-card style (score + top 2 tags); full = search result style */
  variant?: "compact" | "full";
}

export function TrustSummaryBadge({ summary, variant = "compact" }: TrustSummaryBadgeProps) {
  const { t } = useTranslation();
  if (!summary || summary.publicAttestationCount === 0) return null;

  const maxTags = variant === "compact" ? 2 : 3;
  const tags = summary.topTags.slice(0, maxTags);

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-warning-foreground ">
        <Shield className="h-3 w-3" />
        {summary.trustScoreGlobal}
      </span>
      {variant === "full" && (
        <span className="text-[11px] text-muted-foreground">
          {t("uiTrustSummaryBadge.trustedBy")} {summary.publicAttestationCount}
        </span>
      )}
      {tags.map((tag) => (
        <Badge
          key={tag}
          variant="outline"
          className="text-[11px] px-1 py-0 h-4 bg-warning/5 text-warning-foreground border-warning/30 "
        >
          {tag}
        </Badge>
      ))}
    </div>
  );
}
