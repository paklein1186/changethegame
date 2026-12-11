import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useNavigate } from "react-router-dom";
import { ArrowRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/useAuth";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { supabase } from "@/integrations/supabase/client";
import {
  clearPendingInitiative, createInitiative, entityFor, entityPath, readPendingInitiative, savePendingInitiative,
  type CreatedInitiative, type PendingInitiative,
} from "@/lib/initiativeStart";

/** Le nom affiché : prénom puis nom, sans espaces en trop. */
export function fullName(first: string, last: string): string {
  return [first, last].map((s) => s.trim().replace(/\s+/g, " ")).filter(Boolean).join(" ");
}

/**
 * Fin du parcours « initiative » une fois le compte ouvert : crée la fiche (ou envoie la revendication) avec les
 * droits de la personne, demande son prénom et son nom s'ils manquent, puis ouvre la fiche. L'inscription est tenue
 * pour faite : la langue, le territoire et le reste se complètent dans « Mes parcours » (décision de PA du 11/12).
 */
export default function InitiativeFinish() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { user, refreshProfile } = useAuth();
  useDocumentTitle(t("initiativeStart.finish.pageTitle"));
  const [pending, setPending] = useState<PendingInitiative | null>(() => readPendingInitiative());
  const [created, setCreated] = useState<CreatedInitiative | null>(pending?.created ?? null);
  const [error, setError] = useState<string | null>(null);
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [saving, setSaving] = useState(false);
  const started = useRef(false);

  const create = async () => {
    if (!user?.id || !pending) return;
    setError(null);
    try {
      const done = await createInitiative(supabase, user.id, pending);
      const next = { ...pending, created: done };
      savePendingInitiative(next);
      setPending(next);
      setCreated(done);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  useEffect(() => {
    if (started.current || !user?.id || !pending || pending.created) return;
    started.current = true;
    void create();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const needsName = !!user && !(user.name ?? "").trim();

  const finish = async (name: string | null) => {
    if (!user?.id || !created || !pending) return;
    setSaving(true);
    try {
      const builds = entityFor(pending.kind) !== "quest" || !!pending.claimGuildId;
      const wasOnboarded = user.hasCompletedOnboarding;
      const update: Record<string, unknown> = {};
      if (name) update.name = name;
      if (!wasOnboarded) {
        Object.assign(update, {
          has_completed_onboarding: true,
          onboarding_skipped: false,
          persona_type: "IMPACT",
          persona_source: "initiative",
          role: builds ? "ECOSYSTEM_BUILDER" : "GAMECHANGER",
        });
      }
      if (Object.keys(update).length) {
        const { error: upErr } = await supabase.from("profiles").update(update as never).eq("user_id", user.id);
        if (upErr) throw upErr;
      }
      if (pending.territoryId) {
        await supabase.from("user_territories").upsert(
          [{ user_id: user.id, territory_id: pending.territoryId }],
          { onConflict: "user_id,territory_id", ignoreDuplicates: true },
        );
      }
      if (!wasOnboarded) {
        // L'alerte « nouvel inscrit » est écrite par la base à la création du profil (alert_admins_new_user).
        supabase.functions.invoke("send-welcome-email", { body: { userId: user.id, lang: i18n.language } });
      }
      clearPendingInitiative();
      try {
        localStorage.removeItem("guestOnboardingContext");
        sessionStorage.removeItem("guestOnboardingContext");
      } catch { /* stockage indisponible */ }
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
        {error ? (
          <div role="alert" className="space-y-3 rounded-2xl border border-destructive/40 bg-card p-6">
            <h1 className="font-display text-xl font-bold">{t("initiativeStart.finish.errorTitle")}</h1>
            <p className="text-sm text-muted-foreground">{error}</p>
            <Button onClick={() => (created ? finish(needsName ? fullName(first, last) || null : null) : create())}>{t("initiativeStart.finish.retry")}</Button>
          </div>
        ) : !created || !needsName ? (
          <div className="flex flex-col items-center gap-3 text-center" aria-live="polite">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground">
              {pending.claimGuildId ? t("initiativeStart.finish.claiming", { name: pending.name }) : t("initiativeStart.finish.creating", { name: pending.name })}
            </p>
          </div>
        ) : (
          <form
            className="space-y-4 rounded-2xl border border-border bg-card p-6"
            onSubmit={(e) => { e.preventDefault(); const n = fullName(first, last); if (n) void finish(n); }}
          >
            <div>
              <h1 className="font-display text-xl font-bold text-balance">
                {pending.claimGuildId ? t("initiativeStart.finish.claimedTitle", { name: pending.name }) : t("initiativeStart.finish.createdTitle", { name: pending.name })}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">{t("initiativeStart.finish.nameHint")}</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="first-name">{t("initiativeStart.finish.firstName")}</Label>
                <Input id="first-name" autoComplete="given-name" value={first} maxLength={40} onChange={(e) => setFirst(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="last-name">{t("initiativeStart.finish.lastName")}</Label>
                <Input id="last-name" autoComplete="family-name" value={last} maxLength={40} onChange={(e) => setLast(e.target.value)} />
              </div>
            </div>
            <Button type="submit" className="w-full" disabled={saving || !fullName(first, last)}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{t("initiativeStart.finish.open")}<ArrowRight className="ml-1.5 h-4 w-4" />
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
