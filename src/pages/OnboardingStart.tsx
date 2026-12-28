import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft, ArrowRight, Building2, Check, Compass, Flag, Hash, Loader2, MapPin, Network, Sparkles, Swords, Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { AddTerritoryDialog } from "@/components/AddTerritoryDialog";
import { useAuth } from "@/hooks/useAuth";
import { usePersona } from "@/hooks/usePersona";
import { useToast } from "@/hooks/use-toast";
import { useTopics, useTerritories } from "@/hooks/useSupabaseData";
import { useSpokenLanguages, AVAILABLE_LANGUAGES } from "@/hooks/useSpokenLanguages";
import { supabase } from "@/integrations/supabase/client";
import { destinationAfterOnboarding, INTENTS, isIntent, profileFromIntent, startForPosture, type Intent } from "@/lib/onboardingIntent";
import { clearPosture, getPosture } from "@/lib/posture";
import { matchesSearch } from "@/lib/searchText";
import { uiLanguage } from "@/lib/language";
import { cn } from "@/lib/utils";
import { clearPostAuthRedirect, readPostAuthRedirect } from "@/lib/postAuthRedirect";

const ICONS: Record<Intent, typeof Users> = {
  join_guild: Users, register_org: Building2, claim: Flag, network: Network, join_quest: Swords, skills: Sparkles, discover: Compass,
};
const STEPS = ["intent", "languages", "territory", "interests"] as const;
const SHOWN_TERRITORIES = 30;

function readGuestContext(): { persona?: string; is_org_rep?: boolean; interest_topic_ids?: string[] } | null {
  try {
    const raw = localStorage.getItem("guestOnboardingContext") || sessionStorage.getItem("guestOnboardingContext");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Inscription par l'intention (décision de PA, 11/12) : « Qu'est-ce qui vous amène ? », puis langues, territoire et
 * centres d'intérêt, et l'on arrive sur le parcours choisi. L'ancien profil détaillé (/onboarding/complet) mène à « Mes parcours ».
 */
export default function OnboardingStart() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user: authUser, refreshProfile } = useAuth();
  const { persona } = usePersona();
  const { toast } = useToast();
  const { data: topics = [] } = useTopics();
  const { data: territories = [] } = useTerritories();
  const { saveSpokenLanguages } = useSpokenLanguages();

  const [pendingRedirect] = useState(() => readPostAuthRedirect());
  // La porte choisie sur la home répond déjà à la première question.
  const [fromPosture] = useState(() => {
    const start = startForPosture(getPosture(), searchParams.get("intent"), pendingRedirect);
    // La porte ne sert qu'une fois : au passage suivant, l'onboarding pose sa question au lieu de renvoyer au même endroit.
    if (start && "redirect" in start) clearPosture();
    return start;
  });
  const [step, setStep] = useState(fromPosture && "intent" in fromPosture ? 1 : 0);
  const [saving, setSaving] = useState(false);
  const [intent, setIntent] = useState<Intent | null>(() => {
    const asked = searchParams.get("intent");
    if (isIntent(asked)) return asked;
    if (fromPosture && "intent" in fromPosture) return fromPosture.intent;
    if (searchParams.get("org") === "1" || readGuestContext()?.is_org_rep) return "register_org";
    return null;
  });
  const [languages, setLanguages] = useState<string[]>(() => [uiLanguage(i18n.language)]);
  const [territorySearch, setTerritorySearch] = useState("");
  const [selectedTerritories, setSelectedTerritories] = useState<string[]>([]);
  const [selectedTopics, setSelectedTopics] = useState<string[]>(() => readGuestContext()?.interest_topic_ids ?? []);

  // Ce qui a déjà été choisi (inscription reprise, assistant d'accueil) reste coché.
  useEffect(() => {
    if (!authUser?.id) return;
    let alive = true;
    void (async () => {
      const [{ data: ut }, { data: utr }, { data: usl }] = await Promise.all([
        supabase.from("user_topics").select("topic_id").eq("user_id", authUser.id),
        supabase.from("user_territories").select("territory_id").eq("user_id", authUser.id),
        supabase.from("user_spoken_languages").select("language_code").eq("user_id", authUser.id).order("sort_order"),
      ]);
      if (!alive) return;
      if (ut?.length) setSelectedTopics((p) => Array.from(new Set([...p, ...ut.map((r) => r.topic_id)])));
      if (utr?.length) setSelectedTerritories((p) => Array.from(new Set([...p, ...utr.map((r) => r.territory_id)])));
      if (usl?.length) setLanguages(usl.map((r) => r.language_code));
    })();
    return () => { alive = false; };
  }, [authUser?.id]);

  const territoryMatches = useMemo(() => {
    const q = territorySearch.trim();
    if (!q) return [];
    return territories.filter((tr) => matchesSearch(tr.name, q)).slice(0, SHOWN_TERRITORIES);
  }, [territories, territorySearch]);
  const chosenTerritories = territories.filter((tr) => selectedTerritories.includes(tr.id));

  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  const finish = async () => {
    if (!authUser?.id || saving) return;
    setSaving(true);
    try {
      const { persona_type, role } = profileFromIntent(intent, persona);
      const { error } = await supabase.from("profiles").update({
        has_completed_onboarding: true,
        onboarding_skipped: false,
        persona_type,
        persona_source: "onboarding_intent",
        role,
      } as never).eq("user_id", authUser.id);
      if (error) throw error;
      // L'intention ordonne l'accueil tant que la personne ne porte rien (audit UX du 28/12). À part, et sans bloquer
      // l'inscription : la colonne arrive par migration (20270119480000), parfois appliquée après le code.
      if (intent) await supabase.from("profiles").update({ onboarding_intent: intent } as never).eq("user_id", authUser.id);

      if (languages.length) await saveSpokenLanguages(languages);

      if (selectedTopics.length) {
        await supabase.from("user_topics").upsert(
          selectedTopics.map((topic_id) => ({ user_id: authUser.id, topic_id })),
          { onConflict: "user_id,topic_id", ignoreDuplicates: true },
        );
        await supabase.from("follows").upsert(
          selectedTopics.map((target_id) => ({ follower_id: authUser.id, target_type: "TOPIC", target_id })) as never,
          { onConflict: "follower_id,target_type,target_id", ignoreDuplicates: true },
        );
      }
      if (selectedTerritories.length) {
        await supabase.from("user_territories").upsert(
          selectedTerritories.map((territory_id) => ({ user_id: authUser.id, territory_id })),
          { onConflict: "user_id,territory_id", ignoreDuplicates: true },
        );
      }

      try {
        localStorage.removeItem("guestOnboardingContext");
        sessionStorage.removeItem("guestOnboardingContext");
      } catch { /* stockage indisponible */ }
      clearPostAuthRedirect();

      // L'alerte « nouvel inscrit » est écrite par la base à la création du profil (alert_admins_new_user).
      supabase.functions.invoke("send-welcome-email", { body: { userId: authUser.id, lang: i18n.language } });

      await refreshProfile();
      navigate(destinationAfterOnboarding(intent, pendingRedirect), { replace: true });
    } catch (e) {
      toast({ title: t("uiOnboarding.errorSaving"), description: (e as Error).message, variant: "destructive" });
      setSaving(false);
    }
  };

  const current = STEPS[step];
  const canGoOn = current !== "intent" || intent !== null;
  const next = () => (step === STEPS.length - 1 ? finish() : setStep(step + 1));


  // Initiative, communauté, contribution : leur parcours crée tout de suite ce que la personne porte.
  if (fromPosture && "redirect" in fromPosture) return <Navigate to={fromPosture.redirect} replace />;
  return (
    <div className="min-h-screen bg-background px-4 py-8 sm:py-14">
      <div className="mx-auto max-w-2xl">
        <div className="mb-6 flex items-center gap-3">
          <Progress value={((step + 1) / STEPS.length) * 100} className="h-1.5" aria-label={t("onboardingStart.stepOf", { step: step + 1, total: STEPS.length })} />
          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{t("onboardingStart.stepOf", { step: step + 1, total: STEPS.length })}</span>
        </div>

        {current === "intent" && (
          <section>
            <h1 className="font-display text-2xl font-bold">{t("onboardingStart.intent.title")}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{t("onboardingStart.intent.subtitle")}</p>
            <div className="mt-6 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label={t("onboardingStart.intent.title")}>
              {INTENTS.map((key) => {
                const Icon = ICONS[key];
                const on = intent === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setIntent(key)}
                    className={cn(
 "flex items-start gap-3 rounded-xl border-2 p-3 text-left transition-colors",
                      on ? "border-primary bg-primary/5" : "border-border hover:border-primary/40",
                      key === "discover" && "sm:col-span-2",
                    )}
                  >
                    <Icon className={cn("mt-0.5 h-5 w-5 shrink-0", on ? "text-primary" : "text-muted-foreground")} />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{t(`onboardingStart.intent.options.${key}.label`)}</span>
                      <span className="block text-xs text-muted-foreground">{t(`onboardingStart.intent.options.${key}.desc`)}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {current === "languages" && (
          <section>
            <h1 className="font-display text-2xl font-bold">{t("onboardingStart.languages.title")}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{t("onboardingStart.languages.subtitle")}</p>
            <div className="mt-6 grid gap-2 sm:grid-cols-2">
              {AVAILABLE_LANGUAGES.map((lang) => {
                const on = languages.includes(lang.code);
                return (
                  <button
                    key={lang.code}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setLanguages((p) => toggle(p, lang.code))}
                    className={cn("flex items-center gap-3 rounded-xl border-2 p-3 text-left", on ? "border-primary bg-primary/5" : "border-border hover:border-primary/40")}
                  >
                    <span className="text-xl" aria-hidden="true">{lang.flag}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">{lang.native}</span>
                      <span className="block text-xs text-muted-foreground">{lang.label}</span>
                    </span>
                    {on && <Check className="h-4 w-4 shrink-0 text-primary" />}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {current === "territory" && (
          <section>
            <h1 className="font-display text-2xl font-bold">{t("onboardingStart.territory.title")}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{t("onboardingStart.territory.subtitle")}</p>
            {chosenTerritories.length > 0 && (
              <ul className="mt-4 flex flex-wrap gap-1.5">
                {chosenTerritories.map((tr) => (
                  <li key={tr.id}>
                    <button type="button" aria-pressed="true" onClick={() => setSelectedTerritories((p) => toggle(p, tr.id))}
                      className="inline-flex items-center gap-1 rounded-full border border-accent bg-accent px-3 py-1.5 text-xs font-medium text-accent-foreground">
                      <MapPin className="h-3 w-3" />{tr.name}<Check className="h-3 w-3" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-4 flex gap-2">
              <Input value={territorySearch} onChange={(e) => setTerritorySearch(e.target.value)} placeholder={t("onboardingStart.territory.search")} maxLength={80} aria-label={t("onboardingStart.territory.search")} />
              <AddTerritoryDialog onCreated={(id) => { setSelectedTerritories((p) => [...p, id]); setTerritorySearch(""); }} />
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {territoryMatches.filter((tr) => !selectedTerritories.includes(tr.id)).map((tr) => (
                <button key={tr.id} type="button" aria-pressed="false" onClick={() => setSelectedTerritories((p) => [...p, tr.id])}
                  className="rounded-full border border-border px-3 py-1.5 text-xs font-medium hover:border-accent/50">
                  {tr.name}
                </button>
              ))}
              {territorySearch.trim() && territoryMatches.length === 0 && (
                <p className="text-xs text-muted-foreground">{t("onboardingStart.territory.none")}</p>
              )}
            </div>
          </section>
        )}

        {current === "interests" && (
          <section>
            <h1 className="font-display text-2xl font-bold">{t("onboardingStart.interests.title")}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{t("onboardingStart.interests.subtitle")}</p>
            <div className="mt-6 flex flex-wrap gap-1.5">
              {topics.map((topic) => {
                const on = selectedTopics.includes(topic.id);
                return (
                  <button key={topic.id} type="button" aria-pressed={on} onClick={() => setSelectedTopics((p) => toggle(p, topic.id))}
                    className={cn("inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium", on ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary/40")}>
                    <Hash className="h-3 w-3" />{topic.name}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <div className="mt-8 flex items-center justify-between gap-3">
          <Button variant="ghost" onClick={() => setStep(step - 1)} className={step === 0 ? "invisible" : ""} disabled={saving}>
            <ArrowLeft className="mr-1.5 h-4 w-4" />{t("onboardingStart.back")}
          </Button>
          <div className="flex items-center gap-2">
            {current !== "intent" && step < STEPS.length - 1 && (
              <Button variant="ghost" onClick={next} disabled={saving}>{t("onboardingStart.skip")}</Button>
            )}
            <Button onClick={next} disabled={!canGoOn || saving}>
              {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              {step === STEPS.length - 1 ? t("onboardingStart.finish") : t("onboardingStart.next")}
              {!saving && <ArrowRight className="ml-1.5 h-4 w-4" />}
            </Button>
          </div>
        </div>

      </div>
    </div>
  );
}
