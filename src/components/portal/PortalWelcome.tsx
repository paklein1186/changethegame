import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ArrowRight, Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { autoFollowEntity } from "@/hooks/useFollow";
import { formatPlanPrice, groupPlansByProfile } from "@/lib/portal";
import { cn } from "@/lib/utils";

export interface PortalGuild {
  id: string;
  name: string;
  logo_url: string | null;
  join_policy: "OPEN" | "APPROVAL_REQUIRED" | "INVITE_ONLY";
  euro_membership_enabled: boolean | null;
  application_questions: unknown;
}

interface Plan { id: string; code: string; label: string; description: string | null; base_amount_cents: number | null; currency: string | null; billing_interval: string | null; badge_codes: string[] | null; per_seat?: boolean | null }
type Choice = "free" | "member" | "later";

/**
 * Accueil après connexion depuis un site sœur : qui est la personne, puis comment elle rejoint la guilde du site
 * (gratuitement selon la règle d'adhésion de la guilde, ou en adhérant avec une formule, payée ensuite sur le site).
 * `onDone(chemin)` : chemin du site où aller après le retour (paiement de la formule), ou null.
 * Guilde à formules par siège : adhérer passe par /rejoindre (pour soi, un lieu ou une organisation, nombre de sièges,
 * paiement), puis revient ici rendre la main au site : `onJoin()`.
 */
export function PortalWelcome({ guild, site, clientName, userId, onDone, onJoin }: {
  guild: PortalGuild;
  site: string;
  clientName: string;
  userId: string;
  onDone: (sitePath: string | null) => Promise<void> | void;
  onJoin: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [step, setStep] = useState<1 | 2>(1);
  const [name, setName] = useState("");
  const [profileCode, setProfileCode] = useState<string>("");
  const [choice, setChoice] = useState<Choice>("free");
  const [planCode, setPlanCode] = useState<string>("");
  const [answers, setAnswers] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["portal-welcome", guild.id, userId],
    queryFn: async () => {
      const [plans, profile, member, application] = await Promise.all([
        (supabase as any).from("guild_membership_plans")
          .select("id, code, label, description, base_amount_cents, currency, billing_interval, badge_codes, per_seat")
          .eq("guild_id", guild.id).eq("active", true).order("sort_order"),
        supabase.from("profiles").select("name").eq("user_id", userId).maybeSingle(),
        supabase.from("guild_members").select("role").eq("guild_id", guild.id).eq("user_id", userId).maybeSingle(),
        supabase.from("guild_applications").select("id").eq("guild_id", guild.id).eq("applicant_user_id", userId).eq("status", "PENDING").maybeSingle(),
      ]);
      return {
        plans: (plans.data ?? []) as Plan[],
        name: (profile.data?.name as string | undefined) ?? "",
        isMember: !!member.data,
        pending: !!application.data,
      };
    },
  });

  useEffect(() => { if (data && !name) setName(data.name); }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  // Nom déjà donné et aucun profil à choisir : l'étape 1 ne demanderait rien de nouveau.
  const [skippedNameStep, setSkippedNameStep] = useState(false);

  const plans = data?.plans ?? [];
  // Formules par siège : la même cotisation pour tous ; « qui adhère » (soi, un lieu, une organisation) se dit sur /rejoindre.
  const bySeat = !!guild.euro_membership_enabled && plans.some((p) => p.per_seat);
  // « Qui êtes-vous ? » : un profil par badge (citoyen, accompagnant, lieu…) ; ses formules ne viennent qu'ensuite.
  const profiles = useMemo(() => groupPlansByProfile(plans), [plans]);
  const profileName = (code: string, fallback: string) => t(`portal.profiles.${code}.name`, { defaultValue: fallback });
  const profileHint = (code: string, fallback: string | null) => t(`portal.profiles.${code}.hint`, { defaultValue: fallback ?? "" });
  // Formules proposées à l'adhésion : celles du profil choisi, ou toutes pour « Je découvre ».
  const offeredPlans = profiles.find((p) => p.code === profileCode)?.plans ?? plans;
  const canPay = !!guild.euro_membership_enabled && offeredPlans.length > 0;
  const questions = useMemo(
    () => (Array.isArray(guild.application_questions) ? (guild.application_questions as unknown[]).filter((q): q is string => typeof q === "string" && !!q.trim()) : []),
    [guild.application_questions],
  );
  const needsApplication = guild.join_policy === "APPROVAL_REQUIRED" && !data?.isMember && !data?.pending;
  const freeLabel = data?.isMember
    ? t("portal.welcome.alreadyMember")
    : guild.join_policy === "OPEN" ? t("portal.welcome.joinFree")
    : guild.join_policy === "APPROVAL_REQUIRED" ? (data?.pending ? t("portal.welcome.pending") : t("portal.welcome.applyFree"))
    : t("portal.welcome.followFree");
  const freeHint = data?.isMember
    ? t("portal.welcome.alreadyMemberHint")
    : guild.join_policy === "OPEN" ? t("portal.welcome.joinFreeHint")
    : guild.join_policy === "APPROVAL_REQUIRED" ? t("portal.welcome.applyFreeHint")
    : t("portal.welcome.followFreeHint");

  const goToStep2 = () => {
    // Une seule formule pour ce profil : elle est déjà choisie. Plusieurs : la personne choisit.
    const list = profiles.find((p) => p.code === profileCode)?.plans ?? plans;
    setPlanCode(list.length === 1 ? list[0].code : "");
    setAnswers(questions.map(() => ""));
    setStep(2);
  };

  const finish = async () => {
    setBusy(true);
    setError(null);
    try {
      if (name.trim() && name.trim() !== data?.name) {
        await supabase.from("profiles").update({ name: name.trim() }).eq("user_id", userId);
      }
      if (choice !== "later" && !data?.isMember) {
        // Rejoindre selon la règle de la guilde ; dans tous les cas, la personne la suit.
        if (guild.join_policy === "OPEN") {
          const { error: err } = await supabase.from("guild_members").insert({ guild_id: guild.id, user_id: userId, role: "MEMBER" });
          if (err && err.code !== "23505") throw err;
        } else if (needsApplication) {
          const { error: err } = await supabase.from("guild_applications").insert({
            guild_id: guild.id, applicant_user_id: userId, status: "PENDING",
            answers: questions.map((question, i) => ({ question, answer: answers[i] ?? "" })),
          });
          if (err && err.code !== "23505") throw err;
        }
        await autoFollowEntity(userId, "GUILD", guild.id);
      }
      if (choice === "member" && bySeat) { onJoin(); return; }
      const plan = choice === "member" ? offeredPlans.find((p) => p.code === planCode) : null;
      await onDone(plan ? `/adherer?formule=${encodeURIComponent(plan.code)}` : null);
    } catch (e: any) {
      setError(e?.message ?? t("portal.welcome.error"));
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!data || skippedNameStep) return;
    setSkippedNameStep(true);
    if (data.name.trim() && (data.plans.length === 0 || bySeat)) goToStep2();
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  if (isLoading || !data) {
    return <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> {t("portal.welcome.loading")}</div>;
  }

  const option = (value: Choice, title: string, hint: string, extra?: React.ReactNode) => (
    <label className={cn("block cursor-pointer rounded-xl border p-4 transition-colors", choice === value ? "border-primary bg-primary/5" : "border-border hover:border-primary/40")}>
      <div className="flex items-start gap-3">
        <input type="radio" name="portal-choice" value={value} checked={choice === value} onChange={() => setChoice(value)} className="mt-1 accent-[hsl(var(--primary))]" />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-sm font-semibold">{title}</p>
          <p className="text-xs text-muted-foreground">{hint}</p>
          {choice === value && extra}
        </div>
      </div>
    </label>
  );

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        {guild.logo_url && <img src={guild.logo_url} alt="" className="h-10 w-10 rounded-lg object-cover" />}
        <div>
          <p className="text-xs text-muted-foreground">{t("portal.welcome.step", { step, total: 2 })}</p>
          <h1 className="text-lg font-semibold">{step === 1 ? t("portal.welcome.whoTitle") : t("portal.welcome.joinTitle", { guild: guild.name })}</h1>
        </div>
      </div>

      {step === 1 ? (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="portal-welcome-name">{t("portal.welcome.nameLabel")}</Label>
            <Input id="portal-welcome-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" />
          </div>
          {plans.length > 0 && !bySeat && (
            <fieldset className="space-y-2">
              <legend className="mb-1 text-sm font-medium">{t("portal.welcome.profileLabel")}</legend>
              {[...profiles.map((g) => ({ code: g.code, label: profileName(g.code, g.plans[0].label), description: profileHint(g.code, g.plans.length === 1 ? g.plans[0].description : null) })), { code: "", label: t("portal.welcome.discovering"), description: t("portal.welcome.discoveringHint") }].map((p) => (
                <label key={p.code || "none"} className={cn("flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors", profileCode === p.code ? "border-primary bg-primary/5" : "border-border hover:border-primary/40")}>
                  <input type="radio" name="portal-profile" checked={profileCode === p.code} onChange={() => setProfileCode(p.code)} className="mt-1 accent-[hsl(var(--primary))]" />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{p.label}</span>
                    {p.description && <span className="block text-xs text-muted-foreground">{p.description}</span>}
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          <Button className="w-full" onClick={goToStep2} disabled={!name.trim()}>
            {t("portal.welcome.continue")} <ArrowRight className="ml-1.5 h-4 w-4" />
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          {option("free", freeLabel, freeHint, needsApplication && questions.length > 0 && (
            <div className="space-y-2 pt-2">
              {questions.map((q, i) => (
                <div key={q} className="space-y-1">
                  <Label className="text-xs">{q}</Label>
                  <Textarea rows={2} value={answers[i] ?? ""} onChange={(e) => setAnswers((a) => a.map((v, j) => (j === i ? e.target.value : v)))} />
                </div>
              ))}
            </div>
          ))}
          {canPay && bySeat && option("member", t("portal.welcome.becomeMember"), t("portal.welcome.bySeatHint"))}
          {canPay && !bySeat && option("member", t("portal.welcome.becomeMember"), t("portal.welcome.becomeMemberHint", { site }), (
            <div className="space-y-1.5 pt-2">
              {offeredPlans.map((p) => (
                <label key={p.code} className="flex cursor-pointer items-start justify-between gap-3 rounded-md border border-border px-3 py-2 text-sm">
                  <span className="flex items-start gap-2">
                    <input type="radio" name="portal-plan" checked={planCode === p.code} onChange={() => setPlanCode(p.code)} className="mt-1 accent-[hsl(var(--primary))]" />
                    <span>
                      <span className="block">{p.label}</span>
                      {offeredPlans.length > 1 && p.description && <span className="block text-xs text-muted-foreground">{p.description}</span>}
                    </span>
                  </span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">{formatPlanPrice(p, i18n.language || "fr")}</span>
                </label>
              ))}
            </div>
          ))}
          {option("later", t("portal.welcome.later"), t("portal.welcome.laterHint", { guild: guild.name }))}

          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <div className="flex items-center gap-2 pt-1">
            <Button variant="ghost" onClick={() => setStep(1)} disabled={busy}>{t("portal.welcome.back")}</Button>
            <Button className="flex-1" onClick={finish} disabled={busy || (choice === "member" && !bySeat && !planCode)}>
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />}
              {choice === "member" ? (bySeat ? t("portal.welcome.toJoin") : t("portal.welcome.toPayment", { site })) : t("portal.welcome.backTo", { site })}
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground">{t("portal.welcome.consent", { client: clientName })}</p>
        </div>
      )}
    </div>
  );
}
