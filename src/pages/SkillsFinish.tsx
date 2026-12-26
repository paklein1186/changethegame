import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useNavigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NameForm } from "@/components/start/NameForm";
import { useAuth } from "@/hooks/useAuth";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { supabase } from "@/integrations/supabase/client";
import { clearPendingSkills, newSkills, readPendingSkills, savePendingSkills, type PendingSkills } from "@/lib/skillsStart";
import { completeSignup } from "@/lib/startFinish";

/**
 * Fin de la porte « Je contribue » une fois le compte ouvert : les compétences tapées (confirmées, donc réservables),
 * le LinkedIn, la présentation collée (analysée : ce que le moteur en tire reste à confirmer), le territoire ; puis le
 * prénom et le nom s'ils manquent, et le profil, où le parcours « Vos compétences » prend le relais.
 */
export default function SkillsFinish() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { user, refreshProfile } = useAuth();
  useDocumentTitle(t("skillsStart.pageTitle"));
  const [pending, setPending] = useState<PendingSkills | null>(() => readPendingSkills());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [lastName, setLastName] = useState<string | null>(null);
  const started = useRef(false);

  const save = async () => {
    if (!user?.id || !pending) return;
    setError(null);
    try {
      if (pending.skills.length) {
        const { data: mine } = await supabase.from("capabilities" as never).select("label").eq("owner_type", "profile").eq("owner_id", user.id);
        const toAdd = newSkills(pending.skills, ((mine ?? []) as { label: string }[]).map((c) => c.label));
        if (toAdd.length) {
          const { error: capErr } = await supabase.from("capabilities" as never).insert(
            toAdd.map((label) => ({ owner_type: "profile", owner_id: user.id, label, category: "SKILLS", source: "manual", status: "confirmed", confidence: 0.7 })) as never,
          );
          if (capErr) throw capErr;
        }
      }
      if (pending.linkedinUrl) {
        await supabase.from("profiles").update({ linkedin_url: pending.linkedinUrl } as never).eq("user_id", user.id).is("linkedin_url", null);
      }
      if (pending.cvText) {
        await supabase.from("capability_inputs" as never).upsert({ user_id: user.id, cv_text: pending.cvText, updated_at: new Date().toISOString() } as never);
        // L'analyse propose des compétences à confirmer ; elle peut prendre du temps, on n'attend pas.
        supabase.functions.invoke("opportunity-engine", { body: { mode: "profile" } });
      }
      const next = { ...pending, saved: true };
      savePendingSkills(next);
      setPending(next);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  useEffect(() => {
    if (started.current || !user?.id || !pending || pending.saved) return;
    started.current = true;
    void save();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const needsName = !!user && !(user.name ?? "").trim();

  const finish = async (name: string | null) => {
    if (!user?.id || !pending?.saved) return;
    setSaving(true);
    setLastName(name);
    try {
      await completeSignup(supabase, {
        userId: user.id, wasOnboarded: user.hasCompletedOnboarding, name,
        persona_type: "HYBRID", role: "GAMECHANGER", persona_source: "skills",
        territoryId: pending.territoryId, language: i18n.language,
      });
      clearPendingSkills();
      await refreshProfile();
      // Ce que la personne peut faire tout de suite : les besoins que ses compétences rejoignent (« Pour moi »).
      navigate("/explore?tab=needs", { replace: true });
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  };

  useEffect(() => {
    if (pending?.saved && user && !needsName && !saving && !error) void finish(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending?.saved, needsName]);

  if (!pending) return <Navigate to={user?.hasCompletedOnboarding ? "/" : "/competences"} replace />;

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-md space-y-5">
        {error ? (
          <div role="alert" className="space-y-3 rounded-2xl border border-destructive/40 bg-card p-6">
            <h1 className="font-display text-xl font-bold">{t("initiativeStart.finish.errorTitle")}</h1>
            <p className="text-sm text-muted-foreground">{t("initiativeStart.finish.errorHint")}</p>
            <details className="text-xs text-muted-foreground"><summary className="cursor-pointer">{t("initiativeStart.finish.errorDetails")}</summary><p className="mt-1 break-words">{error}</p></details>
            <Button onClick={() => (pending.saved ? finish(lastName) : save())}>{t("initiativeStart.finish.retry")}</Button>
          </div>
        ) : !pending.saved || !needsName ? (
          <div className="flex flex-col items-center gap-3 text-center" aria-live="polite">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground">{t("skillsStart.saving")}</p>
          </div>
        ) : (
          <NameForm
            title={t("skillsStart.savedTitle", { count: pending.skills.length })}
            submitLabel={t("skillsStart.openProfile")}
            saving={saving}
            onSubmit={(name) => void finish(name)}
          />
        )}
      </div>
    </div>
  );
}
