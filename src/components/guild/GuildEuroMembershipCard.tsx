import { useTranslation } from "react-i18next";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, CreditCard, CalendarClock, Check, Settings2, AlertTriangle } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { useGuildMembership } from "@/hooks/useGuildMembership";
import { Link, useNavigate } from "react-router-dom";
import { MyOpenInvoices } from "@/components/guild/MembershipInvoice";
import { MembershipPayment, openStripePage } from "@/components/guild/MembershipPayment";
import type { PickablePlan } from "@/components/guild/MembershipPackPicker";
import { useConfirmGuildPayment } from "@/hooks/useConfirmGuildPayment";
import { joinPath, planIsActive } from "@/lib/joinGuild";

/**
 * Cotisation de guilde en euros (Stripe), pour les guildes qui ont activé
 * `euro_membership_enabled`. Remplace la carte d'adhésion en Coins.
 * Les packs se prennent sur la page « Rejoindre » ; les anciennes formules, ici.
 */

interface Plan extends PickablePlan {
  active: boolean;
  per_small_place_cents: number;
  per_large_place_cents: number;
  benefits?: string[] | null;
  invoice_allowed?: boolean;
}

interface MyPlan {
  plan_code: string;
  status: string;
  current_period_end: string | null;
  membership_expires_at: string | null;
  cancel_at_period_end: boolean;
}

const euros = (cents: number) =>
  (cents / 100).toLocaleString("fr-BE", { style: "currency", currency: "EUR", maximumFractionDigits: 2 });

export function GuildEuroMembershipCard({ guild }: { guild: any }) {
  const { t } = useTranslation();
  const { session } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const { membership, application, refresh } = useGuildMembership(guild.id);
  const [planCode, setPlanCode] = useState<string>("");
  const [extraPersons, setExtraPersons] = useState(0);
  const [smallPlaces, setSmallPlaces] = useState(0);
  const [largePlaces, setLargePlaces] = useState(0);
  const [compareOpen, setCompareOpen] = useState(false);
  const [portalBusy, setPortalBusy] = useState(false);
  const [highlight, setHighlight] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  // Lien « Gérer ma cotisation » de l'e-mail de rappel (?cotisation=gerer) : on amène la carte à l'écran.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("cotisation") !== "gerer") return;
    setHighlight(true);
    cardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    params.delete("cotisation");
    const rest = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${rest ? `?${rest}` : ""}`);
    const t = window.setTimeout(() => setHighlight(false), 4000);
    return () => window.clearTimeout(t);
  }, []);

  // Les formules retirées ne sont lisibles que par leurs titulaires : elles servent à afficher leur nom, pas à l'achat.
  const { data: readablePlans = [] } = useQuery({
    queryKey: ["guild-membership-plans", guild.id, session?.user?.id ?? null],
    queryFn: async (): Promise<Plan[]> => {
      const { data } = await supabase
        .from("guild_membership_plans" as any)
        .select("*")
        .eq("guild_id", guild.id)
        .order("sort_order");
      return ((data as any) ?? []).map((p: any) => ({ ...p, pack_type: p.pack_type ?? null, included_places: p.included_places ?? 1 })) as Plan[];
    },
  });
  const plans = readablePlans.filter((p) => p.active);

  // Formules déjà souscrites (cumulables) : une ligne par formule.
  const { data: myPlans = [], refetch: refetchMyPlans } = useQuery({
    queryKey: ["user-guild-plans", guild.id, session?.user?.id],
    enabled: !!session?.user?.id,
    queryFn: async (): Promise<MyPlan[]> => {
      const { data } = await supabase
        .from("user_guild_plans" as any)
        .select("plan_code, status, current_period_end, membership_expires_at, cancel_at_period_end")
        .eq("guild_id", guild.id)
        .eq("user_id", session!.user.id)
        .order("created_at");
      return ((data as any) ?? []) as MyPlan[];
    },
  });
  const activeCodes = new Set(myPlans.filter(planIsActive).map((p) => p.plan_code));
  const availablePlans = plans.filter((p) => !activeCodes.has(p.code));
  const [addOpen, setAddOpen] = useState(false);

  useConfirmGuildPayment(guild.id, () => { refresh(); refetchMyPlans(); });

  const plan = plans.find((p) => p.code === planCode) ?? null;
  const total = plan
    ? plan.base_amount_cents +
      plan.per_extra_person_cents * extraPersons +
      plan.per_small_place_cents * smallPlaces +
      plan.per_large_place_cents * largePlaces
    : 0;

  const end = membership?.current_period_end ?? membership?.membership_expires_at;
  const active = membership?.role === "member" && membership?.status === "active" && (!end || new Date(end) > new Date());
  // Seul le payeur a un client Stripe ; un bénéficiaire de code n'a rien à gérer.
  const isPayer = !!membership?.stripe_customer_id && membership?.payer_user_id === session?.user?.id;
  const pastDue = isPayer && membership?.role === "member" && membership?.status === "past_due";
  const needsApproval = guild.requires_application_before_payment || guild.join_policy === "APPROVAL_REQUIRED";
  const isCreator = guild.created_by_user_id === session?.user?.id;
  const blocked = needsApproval && application?.status !== "APPROVED" && !isCreator;

  const openPortal = async () => {
    setPortalBusy(true);
    const { data, error } = await supabase.functions.invoke("guild-euro-portal", {
      body: { guild_id: guild.id, return_url: window.location.href.split("?")[0] },
    });
    const url = (data as any)?.url;
    if (error || !url) {
      setPortalBusy(false);
      toast({
        title: "Impossible d'ouvrir la gestion de la cotisation",
        description: (data as any)?.error ?? "Réessayez dans un instant, ou contactez la guilde.",
        variant: "destructive",
      });
      return;
    }
    openStripePage(url);
    setPortalBusy(false);
  };

  const manageButton = (
    <Button size="sm" variant="outline" className="w-full gap-1.5" onClick={openPortal} disabled={portalBusy}>
      {portalBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Settings2 className="h-3.5 w-3.5" />}
      Gérer ma cotisation
    </Button>
  );

  const priceOf = (p: Plan) =>
    `${euros(p.base_amount_cents)} / ${p.billing_interval === "month" ? "mois" : "an"}${
      p.per_extra_person_cents ? ` + ${euros(p.per_extra_person_cents)} par personne en plus` : ""
    }${
      p.per_small_place_cents || p.per_large_place_cents
        ? ` + ${euros(p.per_small_place_cents)} ou ${euros(p.per_large_place_cents)} par lieu porté`
        : ""
    }`;

  const count = (value: number, set: (n: number) => void, id: string, label: string) => (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs">{label}</Label>
      <Input
        id={id}
        type="number"
        min={0}
        max={500}
        value={value}
        onChange={(e) => set(Math.max(0, Math.min(500, Math.floor(Number(e.target.value) || 0))))}
      />
    </div>
  );

  // Les packs se prennent sur la page « Rejoindre » : on y désigne aussi le lieu ou l'organisation.
  const hasPacks = plans.some((p) => p.pack_type);
  const offered = (active ? availablePlans : plans).filter((p) => !p.pack_type);
  const joinButton = hasPacks && (
    <Button size="sm" className="w-full" variant={active ? "outline" : "default"} asChild>
      <Link to={joinPath(guild.id)}>{t(active ? "joinGuild.manage" : "joinGuild.open")}</Link>
    </Button>
  );
  const purchaseForm = (
    <div className="space-y-3">
      {!active && (
        <p className="text-sm text-muted-foreground">
          Sans cotisation, vous suivez la guilde comme observateur. L'adhésion ouvre l'accès complet
          {guild.membership_benefits_text ? ` : ${guild.membership_benefits_text}` : "."}
        </p>
      )}
      <div className="space-y-1">
        <Label htmlFor="plan" className="text-xs">Votre profil</Label>
        <select
          id="plan"
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          value={planCode}
          onChange={(e) => setPlanCode(e.target.value)}
        >
          <option value="">{t("uiGuildEuroMembershipCard.choisir")}</option>
          {offered.map((p) => (
            <option key={p.code} value={p.code}>
              {p.label} — {euros(p.base_amount_cents)} / {p.billing_interval === "month" ? "mois" : "an"}
            </option>
          ))}
        </select>
      </div>
      <button type="button" className="text-xs text-primary underline underline-offset-2" onClick={() => setCompareOpen(true)}>
        Comparer les formules et ce qu'elles ouvrent
      </button>
      {plan && (plan.description || (plan.benefits ?? []).length > 0) && (
        <div className="rounded-md border border-border bg-muted/30 p-2.5 text-xs space-y-1.5">
          {plan.description && <p>{plan.description}</p>}
          {(plan.benefits ?? []).length > 0 && (
            <ul className="space-y-0.5">
              {(plan.benefits ?? []).map((b) => (
                <li key={b} className="flex gap-1.5"><Check className="h-3 w-3 mt-0.5 shrink-0 text-primary" />{b}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {plan && plan.per_extra_person_cents > 0 &&
        count(extraPersons, setExtraPersons, "extra", `Personnes supplémentaires (${euros(plan.per_extra_person_cents)} chacune)`)}
      {plan && plan.per_small_place_cents > 0 &&
        count(smallPlaces, setSmallPlaces, "small", `Lieux portés de moins de 20 usagers (${euros(plan.per_small_place_cents)})`)}
      {plan && plan.per_large_place_cents > 0 &&
        count(largePlaces, setLargePlaces, "large", `Lieux portés de 20 usagers ou plus (${euros(plan.per_large_place_cents)})`)}
      <MembershipPayment
        plan={plan}
        choice={{ guild_id: guild.id, plan_code: plan?.code, extra_persons: extraPersons, small_places: smallPlaces, large_places: largePlaces }}
        total={total}
        returnUrl={window.location.href.split("?")[0]}
      />
    </div>
  );

  return (
    <div ref={cardRef} className={`rounded-lg border bg-card p-4 space-y-3 transition-shadow ${highlight ? "border-primary ring-2 ring-primary/40" : "border-border"}`}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold flex items-center gap-2"><CreditCard className="h-4 w-4" /> {t("uiGuildEuroMembershipCard.cotisation")}</h3>
        {active && <Badge>Adhérent</Badge>}
      </div>

      {session?.user?.id && (
        <MyOpenInvoices guildId={guild.id} userId={session.user.id} labels={Object.fromEntries(readablePlans.map((p) => [p.code, p.label]))} />
      )}

      {active ? (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground flex items-start gap-1.5">
            <CalendarClock className="h-4 w-4 mt-0.5 shrink-0" />
            <span>
              {!end
                ? "Adhésion active."
                : isPayer && !membership?.cancel_at_period_end
                  ? `Adhésion active, renouvelée automatiquement le ${new Date(end).toLocaleDateString("fr-BE")}. Un rappel vous est envoyé par e-mail une semaine avant.`
                  : `Adhésion active jusqu'au ${new Date(end).toLocaleDateString("fr-BE")}.`}
              {membership?.cancel_at_period_end ? " Le renouvellement est arrêté." : ""}
            </span>
          </p>
          {myPlans.length > 0 && (
            <ul className="space-y-1" aria-label={t("guildPlans.myPlans")}>
              {myPlans.map((mp) => {
                const e = mp.current_period_end ?? mp.membership_expires_at;
                const on = planIsActive(mp);
                return (
                  <li key={mp.plan_code} className="flex items-center justify-between gap-2 rounded-md border border-border px-2.5 py-1.5 text-sm">
                    <span className="min-w-0 truncate">{readablePlans.find((p) => p.code === mp.plan_code)?.label ?? mp.plan_code}</span>
                    <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
                      {e && new Date(e).toLocaleDateString("fr-BE")}
                      <Badge variant={on ? "default" : "outline"}>{on ? t("guildPlans.active") : t("guildPlans.ended")}</Badge>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          {isPayer && manageButton}
          {joinButton}
          {offered.length > 0 && (addOpen ? purchaseForm : (
            <Button size="sm" variant="outline" className="w-full" onClick={() => setAddOpen(true)}>
              {t("guildPlans.addPlan")}
            </Button>
          ))}
        </div>
      ) : pastDue ? (
        <div className="space-y-2">
          <p className="text-sm flex items-start gap-1.5 text-destructive">
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>Le renouvellement de votre cotisation n'a pas pu être prélevé. Mettez à jour votre moyen de paiement : le prélèvement sera retenté automatiquement.</span>
          </p>
          {manageButton}
        </div>
      ) : hasPacks && !(session && blocked) ? (
        <div className="space-y-2">
          {joinButton}
          {session && offered.length > 0 && (addOpen ? purchaseForm : (
            <Button size="sm" variant="ghost" className="w-full" onClick={() => setAddOpen(true)}>{t("joinGuild.classic")}</Button>
          ))}
        </div>
      ) : !session ? (
        <Button size="sm" className="w-full" onClick={() => navigate("/login")}>Se connecter pour adhérer</Button>
      ) : blocked ? (
        <p className="text-sm text-muted-foreground">
          {application?.status === "PENDING"
            ? "Votre candidature est en cours d'examen. Vous pourrez cotiser dès qu'elle sera acceptée."
            : "Cette guilde valide les adhésions : envoyez d'abord une candidature."}
        </p>
      ) : (
        purchaseForm
      )}

      <Dialog open={compareOpen} onOpenChange={setCompareOpen}>
        <DialogContent className="sm:max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Les formules d'adhésion</DialogTitle>
            <DialogDescription>
              {t("guildPlans.compareHint")}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            {plans.filter((p) => !p.pack_type).map((p) => (
              <div key={p.code} className={`rounded-lg border p-3 space-y-2 ${p.code === planCode ? "border-primary" : "border-border"}`}>
                <div>
                  <p className="font-medium text-sm">{p.label}</p>
                  <p className="text-xs text-muted-foreground">{priceOf(p)}</p>
                </div>
                {p.description && <p className="text-xs">{p.description}</p>}
                {(p.benefits ?? []).length > 0 && (
                  <ul className="space-y-0.5 text-xs">
                    {(p.benefits ?? []).map((b) => (
                      <li key={b} className="flex gap-1.5"><Check className="h-3 w-3 mt-0.5 shrink-0 text-primary" />{b}</li>
                    ))}
                  </ul>
                )}
                <Button size="sm" variant={p.code === planCode ? "default" : "outline"} className="w-full" onClick={() => { setPlanCode(p.code); setCompareOpen(false); }}>
                  {p.code === planCode ? t("uiGuildEuroMembershipCard.formuleChoisie") : "Choisir cette formule"}
                </Button>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
