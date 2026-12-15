import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, Download, Loader2, Mail, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import {
  type AccountDeletionBlocker, blockerHref, fetchAccountDeletionBlockers, isKnownBlocker, requestAccountDeletion,
  shareholderMailto,
} from "@/lib/accountDeletion";

export const ACCOUNT_DELETION_BLOCKERS_KEY = ["account-deletion-blockers"] as const;

/** Ce qui reste à régler avant de supprimer un compte, chaque point avec le lien vers l'écran qui le règle. */
export function AccountDeletionBlockerList({ blockers }: { blockers: AccountDeletionBlocker[] }) {
  const { t } = useTranslation();
  return (
    <ul className="space-y-2" data-testid="account-deletion-blockers">
      {blockers.map((b, i) => {
        const text = isKnownBlocker(b.kind)
          ? t(`accountDeletion.blockers.${b.kind}`, { name: b.label ?? "" })
          : t("accountDeletion.blockers.unknown");
        const href = blockerHref(b);
        return (
          <li key={`${b.kind}-${b.entity_id ?? i}`} className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm">
            <p>{text}</p>
            {b.kind === "shareholder" ? (
              <a
                className="mt-1 inline-flex items-center gap-1 font-medium text-primary hover:underline"
                href={shareholderMailto(t("accountDeletion.shareholderMailSubject"), t("accountDeletion.shareholderMailBody"))}
              >
                <Mail className="h-3.5 w-3.5" /> {t("accountDeletion.shareholderLink")}
              </a>
            ) : href ? (
              <Link to={href} className="mt-1 inline-flex items-center gap-1 font-medium text-primary hover:underline">
                {t("accountDeletion.blockerLink")} <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

interface Props {
  /** Télécharge les données de la personne (le bouton « Exporter mes données » de la même page). */
  onExport: () => void;
  exportLoading?: boolean;
}

/**
 * Réglages › Compte et données › « Supprimer mon compte » (décisions de PA du 2026-12-15) : la suppression est
 * immédiate, après la double confirmation (taper DELETE), et refusée tant qu'il reste quelque chose à régler.
 */
export function AccountDeletionSection({ onExport, exportLoading = false }: Props) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<0 | 1>(0);
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const blockersQuery = useQuery({
    queryKey: ACCOUNT_DELETION_BLOCKERS_KEY,
    queryFn: fetchAccountDeletionBlockers,
    enabled: open,
    staleTime: 0,
  });
  const blockers = blockersQuery.data ?? [];
  const checking = open && blockersQuery.isLoading;
  const canDelete = !checking && !blockersQuery.isError && blockers.length === 0;

  const reset = () => {
    setStep(0);
    setConfirmText("");
    setFailure(null);
  };

  const handleDelete = async () => {
    setDeleting(true);
    setFailure(null);
    try {
      const outcome = await requestAccountDeletion();
      if (outcome.ok) {
        setOpen(false);
        toast({ title: t("accountDeletion.doneTitle"), description: t("accountDeletion.doneBody") });
        try {
          await signOut();
        } catch {
          // Le compte n'existe plus : la session locale est effacée quand même.
        }
        navigate("/", { replace: true });
        return;
      }
      if (outcome.blockers.length > 0) {
        qc.setQueryData(ACCOUNT_DELETION_BLOCKERS_KEY, outcome.blockers);
        setStep(0);
        setConfirmText("");
        setFailure(t("accountDeletion.refused"));
        return;
      }
      const text = outcome.code === "auth_delete_failed"
        ? t("accountDeletion.authFailed")
        : outcome.message || t("accountDeletion.failed");
      setFailure(text);
      toast({ title: t("accountDeletion.failed"), description: text, variant: "destructive" });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <p className="text-sm text-muted-foreground mb-3">{t("accountDeletion.intro")}</p>
      <Button variant="destructive" size="sm" onClick={() => { reset(); setOpen(true); }}>
        <Trash2 className="h-4 w-4 mr-1" /> {t("accountDeletion.open")}
      </Button>

      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) reset(); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" /> {t("accountDeletion.dialogTitle")}
            </DialogTitle>
            <DialogDescription>{t("accountDeletion.dialogDescription")}</DialogDescription>
          </DialogHeader>

          {failure && <p role="alert" className="text-sm font-medium text-destructive">{failure}</p>}

          {step === 0 && (
            <div className="space-y-4">
              {checking && (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" /> {t("accountDeletion.checking")}
                </p>
              )}
              {blockersQuery.isError && (
                <div className="space-y-2">
                  <p className="text-sm text-destructive">{t("accountDeletion.checkFailed")}</p>
                  <Button variant="outline" size="sm" onClick={() => blockersQuery.refetch()}>{t("accountDeletion.retry")}</Button>
                </div>
              )}
              {blockers.length > 0 && (
                <div className="space-y-2">
                  <p className="text-sm font-medium">{t("accountDeletion.blockedTitle")}</p>
                  <AccountDeletionBlockerList blockers={blockers} />
                </div>
              )}

              <div className="space-y-1">
                <p className="text-sm font-medium">{t("accountDeletion.erasedTitle")}</p>
                <ul className="text-sm text-muted-foreground space-y-1 list-disc pl-5">
                  <li>{t("accountDeletion.erasedProfile")}</li>
                  <li>{t("accountDeletion.erasedSkills")}</li>
                  <li>{t("accountDeletion.erasedTraces")}</li>
                  <li>{t("accountDeletion.erasedMemberships")}</li>
                </ul>
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium">{t("accountDeletion.keptTitle")}</p>
                <ul className="text-sm text-muted-foreground space-y-1 list-disc pl-5">
                  <li>{t("accountDeletion.keptContent")}</li>
                  <li>{t("accountDeletion.keptContributions")}</li>
                  <li>{t("accountDeletion.keptHistory")}</li>
                </ul>
              </div>

              <div className="rounded-md border p-3 space-y-2">
                <p className="text-sm text-muted-foreground">{t("accountDeletion.exportHint")}</p>
                <Button variant="outline" size="sm" disabled={exportLoading} onClick={onExport}>
                  {exportLoading ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Download className="h-4 w-4 mr-1" />}
                  {t("accountDeletion.exportButton")}
                </Button>
              </div>

              <Button variant="destructive" className="w-full" disabled={!canDelete} onClick={() => { setFailure(null); setStep(1); }}>
                {t("accountDeletion.continue")}
              </Button>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                {t("accountDeletion.confirmBefore")} <span className="font-mono font-semibold text-destructive">DELETE</span>{" "}
                {t("accountDeletion.confirmAfter")}
              </p>
              <Input
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder={t("accountDeletion.confirmPlaceholder")}
                aria-label={t("accountDeletion.confirmPlaceholder")}
                className="font-mono"
              />
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setStep(0)} disabled={deleting}>{t("accountDeletion.back")}</Button>
                <Button
                  variant="destructive"
                  className="flex-1"
                  disabled={confirmText !== "DELETE" || !canDelete || deleting}
                  onClick={handleDelete}
                >
                  {deleting && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
                  {deleting ? t("accountDeletion.deleting") : t("accountDeletion.confirm")}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
