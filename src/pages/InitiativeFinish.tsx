import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useNavigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NameForm } from "@/components/start/NameForm";
import { useAuth } from "@/hooks/useAuth";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { supabase } from "@/integrations/supabase/client";
import {
  clearPendingInitiative, createInitiative, entityFor, entityPath, initiativeNeedsConfirmation, readPendingInitiative, savePendingInitiative,
  type CreatedInitiative, type PendingInitiative,
} from "@/lib/initiativeStart";
import { completeSignup } from "@/lib/startFinish";

/**
 * Fin du parcours « initiative » une fois le compte ouvert : crée la fiche (ou envoie la revendication) avec les
 * droits de la personne, demande son prénom et son nom s'ils manquent, puis ouvre la fiche. L'inscription est tenue
 * pour faite : la photo, LinkedIn, les centres d'intérêt se complètent dans « Mes parcours » (décision de PA du 11/12).
 */
export default function InitiativeFinish() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { user, refreshProfile } = useAuth();
  useDocumentTitle(t("initiativeStart.finish.pageTitle"));
  const [pending, setPending] = useState<PendingInitiative | null>(() => readPendingInitiative());
  const [created, setCreated] = useState<CreatedInitiative | null>(pending?.created ?? null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [lastName, setLastName] = useState<string | null>(null);
  const started = useRef(false);
  // Revenue longtemps après avoir choisi « Continuer » : on demande avant de publier (voir initiativeNeedsConfirmation).
  const [confirmed, setConfirmed] = useState(() => !initiativeNeedsConfirmation(pending));

  const create = async () => {
    if (!user?.id || !pending) return;
    setError(null);
    try {
      let current: PendingInitiative = pending;
      const done = await createInitiative(supabase, user.id, pending, (inserted) => {
        current = { ...current, inserted };
        savePendingInitiative(current);
        setPending(current);
      });
      const next: PendingInitiative = { ...current, created: done, inserted: null };
      savePendingInitiative(next);
      setPending(next);
      setCreated(done);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  useEffect(() => {
    if (!confirmed || started.current || !user?.id || !pending || pending.created) return;
    started.current = true;
    void create();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, confirmed]);

  const dropIt = () => {
    clearPendingInitiative();
    navigate(user?.hasCompletedOnboarding ? "/" : "/onboarding", { replace: true });
  };

  const needsName = !!user && !(user.name ?? "").trim();

  const finish = async (name: string | null) => {
    if (!user?.id || !created || !pending) return;
    setSaving(true);
    setLastName(name);
    try {
      const builds = entityFor(pending.kind) !== "quest" || !!pending.claimGuildId;
      await completeSignup(supabase, {
        userId: user.id, wasOnboarded: user.hasCompletedOnboarding, name,
        persona_type: "IMPACT", role: builds ? "ECOSYSTEM_BUILDER" : "GAMECHANGER", persona_source: "initiative",
        territoryId: pending.territoryId, language: i18n.language,
      });
      clearPendingInitiative();
      await refreshProfile();
      navigate(entityPath(created), { replace: true });
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  };

  // Le prénom est déjà connu (Google) : on termine dès que la fiche existe.
  useEffect(() => {
    if (created && user && !needsName && !saving && !error) void finish(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [created, needsName]);

  if (!pending) return <Navigate to={user?.hasCompletedOnboarding ? "/" : "/initiative"} replace />;

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-md space-y-5">
        {!confirmed ? (
          <div className="space-y-4 rounded-2xl border border-border bg-card p-6">
            <h1 className="font-display text-xl font-bold text-balance">
              {pending.claimGuildId ? t("initiativeStart.finish.confirmClaimTitle", { name: pending.name }) : t("initiativeStart.finish.confirmTitle", { name: pending.name })}
            </h1>
            <p className="text-sm text-muted-foreground">{t("initiativeStart.finish.confirmHint")}</p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => setConfirmed(true)}>{pending.claimGuildId ? t("initiativeStart.finish.confirmClaim") : t("initiativeStart.finish.confirmCreate")}</Button>
              <Button variant="ghost" onClick={dropIt}>{t("initiativeStart.finish.confirmDrop")}</Button>
            </div>
          </div>
        ) : error ? (
          <div role="alert" className="space-y-3 rounded-2xl border border-destructive/40 bg-card p-6">
            <h1 className="font-display text-xl font-bold">{t("initiativeStart.finish.errorTitle")}</h1>
            <p className="text-sm text-muted-foreground">{t("initiativeStart.finish.errorHint")}</p>
            <details className="text-xs text-muted-foreground"><summary className="cursor-pointer">{t("initiativeStart.finish.errorDetails")}</summary><p className="mt-1 break-words">{error}</p></details>
            <Button onClick={() => (created ? finish(lastName) : create())}>{t("initiativeStart.finish.retry")}</Button>
          </div>
        ) : !created || !needsName ? (
          <div className="flex flex-col items-center gap-3 text-center" aria-live="polite">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground">
              {pending.claimGuildId ? t("initiativeStart.finish.claiming", { name: pending.name }) : t("initiativeStart.finish.creating", { name: pending.name })}
            </p>
          </div>
        ) : (
          <NameForm
            title={pending.claimGuildId ? t("initiativeStart.finish.claimedTitle", { name: pending.name }) : t("initiativeStart.finish.createdTitle", { name: pending.name })}
            submitLabel={t("initiativeStart.finish.open")}
            saving={saving}
            onSubmit={(name) => void finish(name)}
          />
        )}
      </div>
    </div>
  );
}
