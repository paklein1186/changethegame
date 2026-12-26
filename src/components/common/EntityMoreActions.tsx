import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Flag, MoreHorizontal, Share2, Shield } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CreateTrustEdgeDialog } from "@/components/CreateTrustEdgeDialog";
import { ReportDialog } from "@/components/ReportButton";
import { useToast } from "@/hooks/use-toast";
import { getShareUrl, type ShareEntityType } from "@/lib/shareUrl";
import type { ReportTargetType, TrustNodeType } from "@/types/enums";

interface Props {
  share: { entityType: ShareEntityType; entityId: string; entityName?: string };
  /** Absent : pas de « Donner ma confiance » (visiteur, sa propre fiche, quête pas terminée…). */
  trust?: { targetNodeType: TrustNodeType; targetNodeId: string; targetName?: string; contextQuestId?: string; contextGuildId?: string };
  /** Absent : pas de « Signaler » (visiteur). */
  report?: { targetType: ReportTargetType; targetId: string };
  /** Actions propres à la page (bloquer une personne…), placées avant Signaler. */
  children?: ReactNode;
}

/**
 * Les actions secondaires d'une page d'entité dans un seul menu « … » (audit design du 26/12) : la rangée de l'en-tête
 * garde l'action principale, Suivre et les outils des responsables, au lieu de 6 à 8 boutons de même poids.
 */
export function EntityMoreActions({ share, trust, report, children }: Props) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [trustOpen, setTrustOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  const shareLink = async () => {
    const url = getShareUrl(share.entityType, share.entityId);
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ title: share.entityName, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast({ title: t("uiShareLinkButton.linkCopied"), description: t("uiShareLinkButton.shareThisLinkWithAnyone") });
    } catch (e) {
      // Partage annulé par la personne : rien à dire.
      if ((e as Error)?.name === "AbortError") return;
      toast({ title: t("uiShareLinkButton.failedToCopy"), variant: "destructive" });
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="ghost" className="h-9 w-9 p-0" aria-label={t("entityTabs.moreActions")}>
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem onSelect={() => void shareLink()}>
            <Share2 className="h-4 w-4 mr-2" /> {t("uiShareLinkButton.share")}
          </DropdownMenuItem>
          {trust && (
            <DropdownMenuItem onSelect={() => setTrustOpen(true)}>
              <Shield className="h-4 w-4 mr-2" /> {t("uiGiveTrustButton.giveTrust")}
            </DropdownMenuItem>
          )}
          {children}
          {report && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setReportOpen(true)} className="text-destructive focus:text-destructive">
                <Flag className="h-4 w-4 mr-2" /> {t("uiReportButton.report")}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {trust && <CreateTrustEdgeDialog open={trustOpen} onOpenChange={setTrustOpen} {...trust} />}
      {report && <ReportDialog targetType={report.targetType} targetId={report.targetId} open={reportOpen} onOpenChange={setReportOpen} />}
    </>
  );
}
