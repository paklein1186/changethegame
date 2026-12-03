import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ArrowLeft, ArrowRight, ExternalLink, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MembershipPackPicker, type PickablePlan } from "@/components/guild/MembershipPackPicker";
import { MembershipPayment } from "@/components/guild/MembershipPayment";
import { MyOpenInvoices } from "@/components/guild/MembershipInvoice";
import { MyPacks, MySeatCodes, type MyPack, type MyPackEntity } from "@/components/join/MyPacks";
import { PackEntityForm } from "@/components/join/PackEntityForm";
import { useAuth } from "@/hooks/useAuth";
import { useConfirmGuildPayment } from "@/hooks/useConfirmGuildPayment";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { callFunction } from "@/lib/callFunction";
import { joinAudiences, joinPath, packEntityOptional, packEntityType, planIsActive, safeSiteReturn, type JoinAudience } from "@/lib/joinGuild";
import { minPlaces, packQuote, type PackPricing } from "@/lib/membershipPacks";
import { clearPortal, portalHost, savePortal } from "@/lib/portal";
import { cn } from "@/lib/utils";

interface Guild {
  id: string; name: string; logo_url: string | null; website_url: string | null; join_policy: string; created_by_user_id: string;
  requires_application_before_payment: boolean | null; euro_membership_enabled: boolean | null; join_page: { title?: string; intro?: string; return_sites?: string[] } | null;
}
type Pack = PickablePlan & PackPricing & { active: boolean; invoice_allowed?: boolean; badge_codes: string[] | null };

/**
 * /rejoindre/:guildId, page d'entrée d'une guilde. On y arrive du site de la guilde (?retour=…) ou de sa page :
 * pour qui, quel lieu ou quelle organisation, paiement. Elle sert aussi à compléter un pack déjà payé, à utiliser un
 * code reçu et à retrouver les codes à transmettre.
 */
export default function JoinGuild() {
  const { guildId = "" } = useParams();
  const [params] = useSearchParams();
  const { t } = useTranslation();
  const { session, loading: authLoading } = useAuth();
  const userId = session?.user?.id ?? null;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const db = supabase as any; // tables des étapes 2 à 4, absentes des types générés

  const { data: guild, isLoading } = useQuery({
    queryKey: ["join-guild", guildId],
    queryFn: async () => {
      // « * » : la colonne join_page n'existe qu'une fois la migration appliquée.
      const { data, error } = await db.from("guilds").select("*").eq("id", guildId).eq("is_deleted", false).maybeSingle();
      if (error) throw error;
      return data as Guild | null;
    },
  });

  // Un pack retiré n'est lisible que par ses titulaires : il sert à afficher leur adhésion, pas à l'achat.
  const { data: packs = [], isLoading: packsLoading } = useQuery({
    queryKey: ["join-guild-packs", guildId, userId],
    queryFn: async () => {
      const { data, error } = await db.from("guild_membership_plans").select("*").eq("guild_id", guildId).order("sort_order");
      if (error) throw error;
      return ((data ?? []) as Pack[]).filter((p) => p.pack_type);
    },
  });

  const mineKey = ["join-guild-mine", guildId, userId];
  const { data: mine } = useQuery({
    queryKey: mineKey,
    enabled: !!userId,
    queryFn: async () => {
      const [plans, entities, decisions, roles, profile, application] = await Promise.all([
        db.from("user_guild_plans").select("plan_code, status, current_period_end, membership_expires_at").eq("guild_id", guildId).eq("user_id", userId),
        db.from("guild_pack_entities").select("plan_code, entity_type, entity_id, territory_id, territory_scale, show_support, claim, claim_status, territories(name)").eq("guild_id", guildId).eq("user_id", userId),
        db.from("guild_badge_validations").select("badge_code, status").eq("guild_id", guildId).eq("user_id", userId),
        db.from("entity_roles").select("*").eq("entity_type", "guild").eq("entity_id", guildId),
        supabase.from("profiles").select("name").eq("user_id", userId!).maybeSingle(),
        supabase.from("guild_applications").select("status").eq("guild_id", guildId).eq("applicant_user_id", userId!).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      ]);
      const rows = (entities.data ?? []) as any[];
      const names = async (table: "guilds" | "companies", type: string) => {
        const ids = rows.filter((r) => r.entity_type === type).map((r) => r.entity_id);
        return ids.length ? ((await supabase.from(table).select("id, name").in("id", ids)).data ?? []) : [];
      };
      const nameOf = new Map((await Promise.all([names("guilds", "GUILD"), names("companies", "COMPANY")])).flat().map((x) => [x.id, x.name] as const));
      return {
        plans: (plans.data ?? []) as { plan_code: string; status: string; current_period_end: string | null; membership_expires_at: string | null }[],
        entities: rows.map((r) => ({ ...r, territory_name: r.territories?.name ?? null, entity_name: nameOf.get(r.entity_id) ?? "" })) as MyPackEntity[],
        decisions: new Map(((decisions.data ?? []) as any[]).map((d) => [d.badge_code as string, d.status as string])),
        badges: new Map(((roles.data ?? []) as any[]).filter((r) => r.code).map((r) => [r.code as string, { name: r.name as string, needs_validation: !!r.needs_validation }])),
        name: profile.data?.name ?? "",
        application: application.data?.status ?? null,
      };
    },
  });
  const refresh = () => { qc.invalidateQueries({ queryKey: mineKey }); qc.invalidateQueries({ queryKey: ["my-seat-codes", guildId] }); };
  useConfirmGuildPayment(guildId, refresh);

  // Arrivée depuis le lien de connexion : le parcours est repris, on l'oublie.
  useEffect(() => { if (session) clearPortal(); }, [session]);
  useDocumentTitle(guild ? t("joinGuild.title", { guild: guild.name }) : t("joinGuild.open"));

  if (isLoading || authLoading || packsLoading || (userId && !mine)) {
    return <main className="flex min-h-screen items-center justify-center bg-background"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></main>;
  }
  const onSale = packs.filter((p) => p.active);
  const active: MyPack[] = packs.flatMap((p) => {
    const row = mine?.plans.find((x) => x.plan_code === p.code && planIsActive(x));
    return row ? [{ code: p.code, label: p.label, pack_type: p.pack_type, badge_codes: p.badge_codes ?? [], end: row.current_period_end ?? row.membership_expires_at }] : [];
  });
  // Guilde sans packs : sa page habituelle dit comment la rejoindre.
  if (!guild || !guild.euro_membership_enabled || (!onSale.length && !active.length)) return <Navigate to={guild ? `/guilds/${guildId}` : "/"} replace />;

  const back = safeSiteReturn(params.get("retour"), guild.website_url, guild.join_page?.return_sites);
  const here = joinPath(guildId, back);
  const site = portalHost(back);
  const needsApproval = guild.requires_application_before_payment || guild.join_policy === "APPROVAL_REQUIRED";
  const blocked = needsApproval && mine?.application !== "APPROVED" && guild.created_by_user_id !== userId && !active.length;

  const start = () => {
    savePortal({ next: here, host: portalHost(guild.website_url) });
    navigate("/portail");
  };

  return (
    <main className="min-h-screen bg-background px-4 py-8 sm:py-12">
      <div className="mx-auto w-full max-w-xl space-y-8">
        <header className="space-y-4">
          <Button variant="ghost" size="sm" className="-ml-3" asChild>
            {back ? <a href={back}><ArrowLeft className="mr-1.5 h-4 w-4" />{t("joinGuild.backTo", { site })}</a> : <Link to={`/guilds/${guildId}`}><ArrowLeft className="mr-1.5 h-4 w-4" />{guild.name}</Link>}
          </Button>
          <div className="flex items-center gap-4">
            {guild.logo_url && <img src={guild.logo_url} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover" />}
            <h1 className="font-display text-2xl font-bold text-balance sm:text-3xl">{guild.join_page?.title?.trim() || t("joinGuild.title", { guild: guild.name })}</h1>
          </div>
          {guild.join_page?.intro?.trim() && <p className="whitespace-pre-line text-muted-foreground">{guild.join_page.intro.trim()}</p>}
        </header>

        {active.length > 0 && mine && (
          <section className="space-y-3">
            <h2 className="font-display text-lg font-semibold">{t("joinGuild.mine.title")}</h2>
            <MyPacks guildId={guildId} packs={active} entities={mine.entities} badges={mine.badges} decisions={mine.decisions} onChanged={refresh} />
          </section>
        )}
        {userId && <MyOpenInvoices guildId={guildId} userId={userId} labels={Object.fromEntries(packs.map((p) => [p.code, p.label]))} />}
        {userId && <MySeatCodes guildId={guildId} userId={userId} labels={new Map(packs.map((p) => [p.code, p.label]))} />}
        {active.length > 0 && (
          <Button asChild>
            {back
              ? <a href={back}>{t("joinGuild.backTo", { site })}<ExternalLink className="ml-1.5 h-4 w-4" /></a>
              : <Link to={`/guilds/${guildId}`}>{t("joinGuild.toGuild", { guild: guild.name })}<ArrowRight className="ml-1.5 h-4 w-4" /></Link>}
          </Button>
        )}

        {blocked && userId ? (
          <section className="space-y-3 rounded-xl border border-border bg-card p-4 text-sm">
            <p>{t(mine?.application === "PENDING" ? "joinGuild.applicationPending" : "joinGuild.applicationFirst")}</p>
            {mine?.application !== "PENDING" && <Button size="sm" asChild><Link to={`/guilds/${guildId}`}>{t("joinGuild.toGuild", { guild: guild.name })}</Link></Button>}
          </section>
        ) : onSale.some((p) => !active.some((a) => a.code === p.code)) && (
          <JoinWizard
            guildId={guildId} userId={userId} name={mine?.name ?? ""} here={here} onStart={start} collapsed={active.length > 0}
            packs={onSale.filter((p) => !active.some((a) => a.code === p.code))} entities={mine?.entities ?? []} onChanged={refresh}
          />
        )}
        {userId ? <RedeemCode onDone={refresh} /> : (
          <p className="text-sm text-muted-foreground">
            {t("joinGuild.haveCode")} <button type="button" className="text-primary underline underline-offset-2" onClick={start}>{t("joinGuild.signIn")}</button>
          </p>
        )}
      </div>
    </main>
  );
}

/** Pour qui ? → lieu ou organisation → paiement. Sans compte, la connexion vient après la première étape lue. */
function JoinWizard({ guildId, userId, name: savedName, here, onStart, collapsed, packs, entities, onChanged }: {
  guildId: string; userId: string | null; name: string; here: string; onStart: () => void; collapsed: boolean;
  packs: Pack[]; entities: MyPackEntity[]; onChanged: () => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(!collapsed);
  const [step, setStep] = useState<"who" | "entity" | "pay">("who");
  const [audience, setAudience] = useState<JoinAudience | null>(null);
  const [planCode, setPlanCode] = useState("");
  const [places, setPlaces] = useState(1);
  const [name, setName] = useState(savedName);
  const audiences = joinAudiences(packs);
  const offered = audiences.find((a) => a.key === audience)?.packs ?? [];
  const pack = offered.find((p) => p.code === planCode) ?? null;
  const quote = pack ? packQuote(pack, places) : null;
  const entity = entities.find((e) => e.plan_code === planCode) ?? null;
  const needsEntity = !!pack && !!packEntityType(pack.pack_type);
  const steps = needsEntity ? (["who", "entity", "pay"] as const) : (["who", "pay"] as const);

  const pickPlan = (code: string) => {
    setPlanCode(code);
    const p = packs.find((x) => x.code === code);
    setPlaces(p ? minPlaces(p) : 1);
  };
  const pickAudience = (key: JoinAudience) => {
    setAudience(key);
    const list = audiences.find((a) => a.key === key)!.packs;
    pickPlan(list.length === 1 ? list[0].code : "");
  };
  const next = async () => {
    if (userId && name.trim() && name.trim() !== savedName) {
      await supabase.from("profiles").update({ name: name.trim() }).eq("user_id", userId);
      onChanged();
    }
    setStep(needsEntity ? "entity" : "pay");
  };

  if (!open) return <div><Button variant="outline" onClick={() => setOpen(true)}>{t("joinGuild.another")}</Button></div>;

  return (
    <section className="space-y-5">
      <header className="space-y-1">
        {userId && <p className="text-xs text-muted-foreground">{t("portal.welcome.step", { step: (steps as readonly string[]).indexOf(step) + 1, total: steps.length })}</p>}
        <h2 className="font-display text-lg font-semibold">{t(`joinGuild.steps.${step !== "entity" ? step : pack?.pack_type === "lieu" ? "place" : "organisation"}`)}</h2>
      </header>

      {step === "who" && (
        <div className="space-y-5">
          <fieldset className="grid gap-2 sm:grid-cols-2">
            <legend className="sr-only">{t("joinGuild.steps.who")}</legend>
            {audiences.map((a) => (
              <label key={a.key} className={cn("flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors", audience === a.key ? "border-primary bg-primary/5" : "border-border hover:border-primary/40")}>
                <input type="radio" name="join-audience" className="mt-1 accent-[hsl(var(--primary))]" checked={audience === a.key} onChange={() => pickAudience(a.key)} />
                <span>
                  <span className="block text-sm font-semibold">{t(`joinGuild.audiences.${a.key}.name`)}</span>
                  <span className="block text-xs text-muted-foreground">{t(`joinGuild.audiences.${a.key}.hint`)}</span>
                </span>
              </label>
            ))}
          </fieldset>
          {audience && <MembershipPackPicker plans={offered} planCode={planCode} onPlan={pickPlan} places={places} onPlaces={setPlaces} />}
          {userId && (
            <div className="space-y-1.5">
              <Label htmlFor="join-name">{t("portal.welcome.nameLabel")}</Label>
              <Input id="join-name" value={name} maxLength={80} autoComplete="name" onChange={(e) => setName(e.target.value)} />
            </div>
          )}
          {userId
            ? <Button className="w-full sm:w-auto" disabled={!quote || !name.trim()} onClick={next}>{t("portal.welcome.continue")}<ArrowRight className="ml-1.5 h-4 w-4" /></Button>
            : (
              <div className="space-y-2">
                <Button className="w-full sm:w-auto" onClick={onStart}>{t("joinGuild.start")}<ArrowRight className="ml-1.5 h-4 w-4" /></Button>
                <p className="text-xs text-muted-foreground">{t("joinGuild.startHint")}</p>
              </div>
            )}
        </div>
      )}

      {step === "entity" && pack && (
        <div className="space-y-4">
          <PackEntityForm key={pack.code} guildId={guildId} plan={pack} initial={entity} submitLabel={t("portal.welcome.continue")} onSaved={() => { onChanged(); setStep("pay"); }} />
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" size="sm" onClick={() => setStep("who")}>{t("joinGuild.back")}</Button>
            {packEntityOptional(pack.pack_type) && <Button variant="ghost" size="sm" onClick={() => setStep("pay")}>{t("joinGuild.entity.later")}</Button>}
          </div>
        </div>
      )}

      {step === "pay" && pack && quote && (
        <div className="space-y-4">
          <dl className="space-y-1 rounded-xl border border-border bg-card p-4 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{t("joinGuild.summary.pack")}</dt><dd className="text-right font-medium">{pack.label}</dd></div>
            {needsEntity && entity && <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{t("joinGuild.summary.for")}</dt><dd className="text-right font-medium break-words">{entity.entity_name}</dd></div>}
            {quote.places > 1 && <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{t("joinGuild.summary.places")}</dt><dd className="font-medium tabular-nums">{quote.places}</dd></div>}
          </dl>
          <MembershipPayment plan={pack} choice={{ guild_id: guildId, plan_code: pack.code, places }} total={quote.amountCents} returnUrl={`${window.location.origin}${here}`} />
          <Button variant="ghost" size="sm" onClick={() => setStep(needsEntity ? "entity" : "who")}>{t("joinGuild.back")}</Button>
        </div>
      )}
    </section>
  );
}

/** « J'ai reçu un code » : une place payée par une organisation ou un réseau. */
function RedeemCode({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error: err } = await callFunction<{ ok: boolean }>("guild-membership-redeem", { code });
    setBusy(false);
    if (err) { setError(t(`joinGuild.redeem.errors.${err.code}`, { defaultValue: t("joinGuild.redeem.errors.other") })); return; }
    setCode("");
    toast({ title: t("joinGuild.redeem.done") });
    onDone();
  };
  return (
    <form onSubmit={submit} className="space-y-1.5 border-t border-border pt-6">
      <Label htmlFor="join-code">{t("joinGuild.redeem.label")}</Label>
      <div className="flex gap-2">
        <Input id="join-code" value={code} maxLength={30} autoComplete="off" onChange={(e) => { setCode(e.target.value.toUpperCase()); setError(null); }} />
        <Button type="submit" variant="outline" className="shrink-0" disabled={busy || !code.trim()}>{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{t("joinGuild.redeem.submit")}</Button>
      </div>
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
    </form>
  );
}
