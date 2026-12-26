import { loginFor } from "@/lib/signupFor";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { formatDistanceToNow } from "date-fns";
import { ArrowLeft, ArrowRight, Building2, ExternalLink, FileText, Loader2, MapPin, Pencil, XCircle } from "lucide-react";
import { PageShell } from "@/components/PageShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AddJobDialog, type JobToEdit } from "@/components/AddJobDialog";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useDeleteJobPosition, useJobPosition } from "@/hooks/useJobPositions";
import { useToast } from "@/hooks/use-toast";
import {
  STRUCTURE_NEEDS_PATH, bearerOfJobPosition, contractLabelKey, remoteLabelKey, structureNeedCategory,
} from "@/lib/structureNeeds";

/**
 * Page of a need without a quest (`/needs/<id>`, a former job offer: PA's decision, 2026-12-14). Shows who carries
 * it and how to reach them; its author edits or closes it here (closing sets `is_active = false`, nothing is deleted).
 */
export default function StructureNeedDetail() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const currentUser = useCurrentUser();
  const isGuest = !currentUser.id;
  const { toast } = useToast();
  const { data: job, isLoading } = useJobPosition(id);
  const closeJob = useDeleteJobPosition();
  const [editOpen, setEditOpen] = useState(false);

  const back = (
    <Link to={STRUCTURE_NEEDS_PATH} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary">
      <ArrowLeft className="h-4 w-4" /> {t("structureNeeds.backToNeeds")}
    </Link>
  );

  if (isLoading) {
    return (
      <PageShell>
        <p className="text-sm text-muted-foreground flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> {t("structureNeeds.loading")}</p>
      </PageShell>
    );
  }

  if (!job) {
    return (
      <PageShell>
        <div className="max-w-2xl space-y-4">
          {back}
          <p className="text-muted-foreground">{t("structureNeeds.notFound")}</p>
        </div>
      </PageShell>
    );
  }

  const bearer = bearerOfJobPosition(job);
  const isOwner = !isGuest && job.created_by_user_id === currentUser.id;
  const contract = contractLabelKey(job.contract_type);
  const remote = remoteLabelKey(job.remote_policy);
  const category = structureNeedCategory(job.contract_type);
  const territories = (job.job_position_territories ?? []).map((jt: any) => jt.territories).filter(Boolean);

  const handleClose = async () => {
    if (!window.confirm(t("structureNeeds.closeConfirm"))) return;
    try {
      await closeJob.mutateAsync({ id: job.id, companyId: job.company_id ?? "" });
      toast({ title: t("structureNeeds.closed") });
    } catch (err: any) {
      toast({ title: t("structureNeeds.closeFailed"), description: err?.message, variant: "destructive" });
    }
  };

  return (
    <PageShell>
      <div className="max-w-2xl space-y-5">
        {back}

        {!job.is_active && (
          <p className="rounded-lg border border-border bg-muted/50 px-3 py-2 text-sm text-muted-foreground">{t("structureNeeds.closedBanner")}</p>
        )}

        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="secondary" className="text-[11px] gap-1"><Building2 className="h-3 w-3" /> {t(bearer.labelKey)}</Badge>
            <Badge variant="outline" className="text-[11px]">{t(`matchOpportunities.category.${category}`, category)}</Badge>
            {contract && <Badge variant="outline" className="text-[11px]">{t(contract)}</Badge>}
            {remote && <Badge variant="outline" className="text-[11px]">{t(remote)}</Badge>}
          </div>
          <h1 className="text-2xl font-display font-bold text-balance">{job.title}</h1>
          <p className="text-sm text-muted-foreground">
            {bearer.name && (
              <>
                {t("structureNeeds.carriedBy")}{" "}
                {bearer.link
                  ? <Link to={bearer.link} className="font-medium text-foreground hover:text-primary">{bearer.name}</Link>
                  : <span className="font-medium text-foreground">{bearer.name}</span>}
                {" · "}
              </>
            )}
            {t("structureNeeds.published", { when: formatDistanceToNow(new Date(job.created_at), { addSuffix: true }) })}
          </p>
        </div>

        {(job.location_text || territories.length > 0) && (
          <div className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            <MapPin className="h-4 w-4" />
            {territories.map((x: any) => <Badge key={x.id} variant="outline" className="text-[11px]">{x.name}</Badge>)}
            {job.location_text && <span>{job.location_text}</span>}
          </div>
        )}

        {job.description && <p className="text-sm leading-relaxed whitespace-pre-line">{job.description}</p>}

        {job.document_url && (
          isGuest ? (
            <Button size="sm" variant="outline" asChild>
              <Link to={loginFor(`/needs/${id}`)}><FileText className="h-3.5 w-3.5 mr-1" /> {t("structureNeeds.loginForDocument")}</Link>
            </Button>
          ) : (
            <Button size="sm" variant="outline" asChild>
              <a href={job.document_url} target="_blank" rel="noopener noreferrer">
                <FileText className="h-3.5 w-3.5 mr-1" /> {job.document_name || t("structureNeeds.document")} <ExternalLink className="h-3 w-3 ml-1" />
              </a>
            </Button>
          )
        )}

        <div className="flex flex-wrap gap-2 border-t border-border pt-4">
          {bearer.link && !isOwner && (
            <Button size="sm" asChild>
              <Link to={bearer.link}>
                {t(bearer.type === "company" ? "structureNeeds.contactOrganization" : "structureNeeds.contactPerson")} <ArrowRight className="h-3.5 w-3.5 ml-1" />
              </Link>
            </Button>
          )}
          {isOwner && (
            <>
              <Button size="sm" variant="outline" onClick={() => setEditOpen(true)}>
                <Pencil className="h-3.5 w-3.5 mr-1" /> {t("structureNeeds.edit")}
              </Button>
              {job.is_active && (
                <Button size="sm" variant="ghost" className="text-destructive" onClick={handleClose} disabled={closeJob.isPending}>
                  <XCircle className="h-3.5 w-3.5 mr-1" /> {t("structureNeeds.close")}
                </Button>
              )}
            </>
          )}
        </div>
      </div>

      {isOwner && (
        <AddJobDialog open={editOpen} onOpenChange={setEditOpen} editJob={job as JobToEdit} />
      )}
    </PageShell>
  );
}
