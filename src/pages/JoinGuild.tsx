import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ArrowLeft, ArrowRight, ExternalLink, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageLanguageSwitcher } from "@/components/PageLanguageSwitcher";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MembershipPayment } from "@/components/guild/MembershipPayment";
import { MyAwaitedTransfers, orderMoney, transfersKey } from "@/components/guild/MembershipTransfer";
import { EntityPicker } from "@/components/join/EntityPicker";
import { EntityRequests } from "@/components/join/EntityRequests";
import { MyBadges, RepresentEntity, type MyBadge, type OccupiedSeat } from "@/components/join/MySeats";
import { DiscoverCtg } from "@/components/join/DiscoverCtg";
import { GuildBadgesForMe } from "@/components/join/GuildBadgesForMe";
import { MyMembership } from "@/components/join/MyMembership";
import { WriteToGuild } from "@/components/guild/WriteToGuild";
import { OccupiedSeats, SeatSpaces, seatSpacesKey } from "@/components/join/SeatSpaces";
import { useAuth } from "@/hooks/useAuth";
import { useConfirmGuildPayment } from "@/hooks/useConfirmGuildPayment";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { callFunction } from "@/lib/callFunction";
import { cleanSeatCode, consentReturn, joinPath, planIsActive, safeSiteReturn, seatTotal, type JoinEntity, type MembershipPlanRow } from "@/lib/joinGuild";
import { clearPortal, portalHost, savePortal } from "@/lib/portal";
import { cn } from "@/lib/utils";

interface Guild {
  id: string; name: string; logo_url: string | null; website_url: string | null; join_policy: string; created_by_user_id: string;
  requires_application_before_payment: boolean | null; euro_membership_enabled: boolean | null; join_page?: { title?: string; intro?: string; return_sites?: string[] } | null;
}
interface SeatPlan { code: string; label: string; description: string | null; active: boolean; per_seat?: boolean; billing_interval: string; base_amount_cents: number; currency: string; transfer_allowed?: boolean }
type MyPlan = MembershipPlanRow;

/**
 * /rejoindre/:guildId, page d'entrée d'une guilde. On y arrive de son site (?retour=…), de sa fiche, ou avec un siège reçu
 * (?siege=…). Deux entrées : « J'adhère » (pour soi ou pour une entité) et « J'occupe un siège ». Une fois adhérente, la
 * personne y retrouve ses badges, les sièges à transmettre et les demandes qu'elle peut décider.
 */
export default function JoinGuild() {
  const { guildId = "" } = useParams();
  const [params] = useSearchParams();
  const { t, i18n } = useTranslation();
  const { session, loading: authLoading } = useAuth();
  const userId = session?.user?.id ?? null;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const db = supabase as any; // tables et fonctions des étapes 1 à 4, absentes des types générés
  const seatCode = cleanSeatCode(params.get("siege"));
  const [entry, setEntry] = useState<"join" | "seat" | null>(seatCode ? "seat" : null);

  const { data: guild, isLoading } = useQuery({
    queryKey: ["join-guild", guildId],
    queryFn: async () => {
      // « * » : la colonne join_page n'existe qu'une fois la migration appliquée.
      const { data, error } = await db.from("guilds").select("*").eq("id", guildId).eq("is_deleted", false).maybeSingle();
      if (error) throw error;
      return data as Guild | null;
    },
  });
  const { data: plans = [], isLoading: plansLoading } = useQuery({
    queryKey: ["join-guild-plans", guildId, userId],
    queryFn: async () => {
      const { data, error } = await db.from("guild_membership_plans").select("*").eq("guild_id", guildId).order("sort_order");
      if (error) throw error;
      return (data ?? []) as SeatPlan[];
    },
  });

  const mineKey = ["join-guild-mine", guildId, userId];
  const { data: mine } = useQuery({
    queryKey: mineKey,
    enabled: !!userId,
    queryFn: async () => {
      const [myPlans, seats, rows, profile, application, level] = await Promise.all([
        db.from("user_guild_plans").select("plan_code, status, current_period_end, membership_expires_at, cancel_at_period_end, stripe_subscription_id, payer_user_id").eq("guild_id", guildId).eq("user_id", userId),
        db.rpc("my_occupied_seats", { p_guild_id: guildId }),
        db.from("guild_affiliations").select("id, entity_type, entity_id, role, status, ends_at").eq("guild_id", guildId).eq("user_id", userId),
        supabase.from("profiles").select("name").eq("user_id", userId!).maybeSingle(),
        supabase.from("guild_applications").select("status").eq("guild_id", guildId).eq("applicant_user_id", userId!).order("created_at", { ascending: false }).limit(1).maybeSingle(),
        db.rpc("guild_member_level", { _guild_id: guildId, _user_id: userId }),
      ]);
      const affiliations = ((rows.data ?? []) as any[]).filter((a) => !a.ends_at || Date.parse(a.ends_at) > Date.now());
      const names = new Map<string, string>();
      for (const [type, table] of [["GUILD", "guilds"], ["COMPANY", "companies"]] as const) {
        const ids = affiliations.filter((a) => a.entity_type === type).map((a) => a.entity_id);
        if (ids.length) for (const x of (await supabase.from(table).select("id, name").in("id", ids)).data ?? []) names.set(x.id, x.name);
      }
      return {
        plans: (myPlans.data ?? []) as MyPlan[],
        seats: (seats.data ?? []) as OccupiedSeat[],
        badges: affiliations.filter((a) => a.role === "membre" && names.has(a.entity_id)).map((a): MyBadge => ({
          id: a.id, entity_type: a.entity_type, entity_id: a.entity_id, name: names.get(a.entity_id)!, status: a.status,
          referent: affiliations.some((r) => r.role === "referent" && r.entity_id === a.entity_id),
        })),
        name: profile.data?.name ?? "",
        application: application.data?.status ?? null,
        level: typeof level.data === "number" ? level.data : 0,
      };
    },
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: mineKey });
    qc.invalidateQueries({ queryKey: ["join-entity-search", guildId] });
    if (userId) {
      qc.invalidateQueries({ queryKey: seatSpacesKey(userId) });
      qc.invalidateQueries({ queryKey: transfersKey(guildId, userId) });
    }
  };
  useConfirmGuildPayment(guildId, () => { setEntry(null); refresh(); });

  // Envoyée par l'accueil d'un site sœur : elle y retourne ensuite pour rendre la main au site.
  const toConsent = consentReturn(params.get("retour"));
  // Arrivée depuis le lien de connexion : le parcours est repris, on l'oublie (sauf pour revenir à l'accueil du site).
  useEffect(() => { if (session && !toConsent) clearPortal(); }, [session, toConsent]);
  useDocumentTitle(guild ? t("joinGuild.title", { guild: guild.name }) : t("joinGuild.open"));

  if (isLoading || authLoading || plansLoading || (userId && !mine)) {
    return <main className="flex min-h-screen items-center justify-center bg-background"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></main>;
  }
  const onSale = plans.filter((p) => p.active && p.per_seat);
  const active = (mine?.plans ?? []).filter((p) => planIsActive(p));
  // Guilde sans formule par siège : sa page habituelle dit comment la rejoindre.
  if (!guild || (!seatCode && !active.length && (!guild.euro_membership_enabled || !onSale.length))) return <Navigate to={guild ? `/guilds/${guildId}` : "/"} replace />;

  const back = toConsent ?? safeSiteReturn(params.get("retour"), guild.website_url, guild.join_page?.return_sites);
  const site = toConsent ? portalHost(guild.website_url) : portalHost(back);
  const returnUrl = `${window.location.origin}${joinPath(guildId, { retour: back })}`;
  const needsApproval = guild.requires_application_before_payment || guild.join_policy === "APPROVAL_REQUIRED";
  const blocked = !!userId && needsApproval && mine?.application !== "APPROVED" && guild.created_by_user_id !== userId;
  const toName = mine?.seats.find((s) => s.destination === "tiers" && !s.entity_id);
  const canJoin = !!guild.euro_membership_enabled && onSale.length > 0;

  const start = () => {
    savePortal({ next: joinPath(guildId, { retour: back, siege: seatCode }), host: portalHost(guild.website_url) });
    navigate("/portail");
  };
  const signIn = (
    <div className="space-y-2">
      <Button className="w-full sm:w-auto" onClick={start}>{t("joinGuild.start")}<ArrowRight className="ml-1.5 h-4 w-4" /></Button>
      <p className="text-xs text-muted-foreground">{t("joinGuild.startHint")}</p>
    </div>
  );

  return (
    <main className="min-h-screen bg-background px-4 py-8 sm:py-12">
      <PageLanguageSwitcher />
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

        {active.length > 0 && userId && mine && (
          <MyMembership guildId={guildId} userId={userId} plans={active} labels={Object.fromEntries(plans.map((p) => [p.code, p.label]))} onChanged={refresh}>
            <OccupiedSeats userId={userId} seats={mine.seats} onChanged={refresh} />
            <Button size="sm" asChild>
              {back
                ? <a href={back}>{t("joinGuild.backTo", { site })}<ExternalLink className="ml-1.5 h-4 w-4" /></a>
                : <Link to={`/guilds/${guildId}`}>{t("joinGuild.toGuild", { guild: guild.name })}<ArrowRight className="ml-1.5 h-4 w-4" /></Link>}
            </Button>
          </MyMembership>
        )}
        {toName && <RepresentEntity key={toName.id} guildId={guildId} seat={toName} onDone={refresh} />}
        {userId && <EntityRequests guildId={guildId} userId={userId} />}
        {userId && <MyAwaitedTransfers guildId={guildId} userId={userId} labels={Object.fromEntries(plans.map((p) => [p.code, p.label]))} />}
        {userId && <SeatSpaces guildId={guildId} userId={userId} returnUrl={returnUrl} onChanged={refresh} />}
        {mine && userId && <GuildBadgesForMe guildId={guildId} userId={userId} guildName={guild.name} canAsk={mine.level >= 1} />}
        {mine && userId && <MyBadges guildId={guildId} userId={userId} badges={mine.badges} canAsk={mine.level >= 1} onChanged={refresh} />}

        <section className="space-y-5">
          <fieldset className="grid gap-2 sm:grid-cols-2">
            <legend className="mb-3 font-display text-lg font-semibold">{t(active.length ? "joinGuild.entries.more" : "joinGuild.entries.title")}</legend>
            {(canJoin ? (["join", "seat"] as const) : (["seat"] as const)).map((key) => (
              <Choice key={key} name="join-entry" checked={entry === key} onChange={() => setEntry(key)} title={t(`joinGuild.entries.${key}.name`)} hint={t(`joinGuild.entries.${key}.hint`)} />
            ))}
          </fieldset>
          {entry && !userId && signIn}
          {entry === "join" && mine && userId && (blocked ? (
            <div className="space-y-3 rounded-xl border border-border bg-card p-4 text-sm">
              <p>{t(mine.application === "PENDING" ? "joinGuild.applicationPending" : "joinGuild.applicationFirst")}</p>
              {mine.application !== "PENDING" && <Button size="sm" asChild><Link to={`/guilds/${guildId}`}>{t("joinGuild.toGuild", { guild: guild.name })}</Link></Button>}
            </div>
          ) : (
            <JoinForm guildId={guildId} userId={userId} name={mine.name} plans={onSale} active={active} onHaveCode={() => setEntry("seat")} returnUrl={returnUrl}
              after={back ? { href: back, label: t("joinGuild.backTo", { site }) } : null} />
          ))}
          {entry === "seat" && mine && userId && (
            <SeatForm guildId={guildId} userId={userId} name={mine.name} initial={seatCode} onDone={(target) => {
              if (target !== guildId) { navigate(joinPath(target)); return; }
              setEntry(null);
              navigate(joinPath(guildId, { retour: back }), { replace: true });
              refresh();
            }} />
          )}
        </section>
        {userId && (
          <section className="space-y-2 rounded-xl border border-border bg-card p-4" aria-labelledby="write-guild-title">
            <h2 id="write-guild-title" className="font-display text-lg font-semibold">{t("guildInbox.title", { guild: guild.name })}</h2>
            <p className="text-sm text-muted-foreground">{t("guildInbox.intro")}</p>
            <WriteToGuild guildId={guildId} guildName={guild.name} />
          </section>
        )}
        {/* Envoyée par la connexion d'un site sœur : d'abord rendre la main au site (la demande de connexion expire),
            le profil se complète ensuite depuis changethegame. */}
        {userId && !toConsent && <DiscoverCtg />}
      </div>
    </main>
  );
}

function Choice({ name, checked, onChange, title, hint }: { name: string; checked: boolean; onChange: () => void; title: string; hint: string }) {
  return (
    <label className={cn("flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors", checked ? "border-primary bg-primary/5" : "border-border hover:border-primary/40")}>
      <input type="radio" name={name} className="mt-1 accent-[hsl(var(--primary))]" checked={checked} onChange={onChange} />
      <span>
        <span className="block text-sm font-semibold">{title}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
    </label>
  );
}

/** Un compte créé par lien e-mail n'a pas encore de nom : c'est ici qu'il se donne. */
async function saveName(userId: string, saved: string, name: string) {
  if (name.trim() && name.trim() !== saved) await supabase.from("profiles").update({ name: name.trim() }).eq("user_id", userId);
}
function NameField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-1.5">
      <Label htmlFor="join-name">{t("portal.welcome.nameLabel")}</Label>
      <Input id="join-name" value={value} maxLength={80} autoComplete="name" onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

/** « J'adhère » : pour moi ou pour une entité, puis les sièges et le paiement. */
function JoinForm({ guildId, userId, name: savedName, plans, active, onHaveCode, returnUrl, after }: {
  guildId: string; userId: string; name: string; plans: SeatPlan[]; active: MyPlan[]; onHaveCode: () => void; returnUrl: string;
  after: { href: string; label: string } | null;
}) {
  const { t, i18n } = useTranslation();
  const [step, setStep] = useState<"who" | "pay">("who");
  const [name, setName] = useState(savedName);
  const [planCode, setPlanCode] = useState(plans[0].code);
  const [who, setWho] = useState<"me" | "entity" | null>(null);
  const [entity, setEntity] = useState<JoinEntity | null>(null);
  const [members, setMembers] = useState(1);
  // Pas de sièges offerts à des personnes hors de l'entité pour l'instant (décision de PA, 2026-12-04).
  const tiers = 0;
  const plan = plans.find((p) => p.code === planCode) ?? plans[0];
  const forEntity = who === "entity";
  // Même règle que le serveur : pour une entité, toute adhésion en cours suffit ; pour soi, la même formule.
  const alreadyMember = active.some((p) => forEntity || p.plan_code === plan.code);
  const total = seatTotal(plan.base_amount_cents, { forEntity, members, tiers, alreadyMember });
  const money = (cents: number) => orderMoney(cents, plan.currency, i18n.language || "fr");
  // Entité déjà adhérente ou déjà suivie par un référent : un jeton de sa part, ou une adhésion individuelle.
  const taken = forEntity && !!entity && !entity.can_order;
  const ready = !!who && !!name.trim() && total.ok && (!forEntity || !!entity) && !taken;

  const seats = (id: string, value: number, set: (n: number) => void, label: string, hint: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type="number" inputMode="numeric" min={0} max={500} className="w-28" value={value} onChange={(e) => set(Math.max(0, Math.min(500, Math.floor(Number(e.target.value) || 0))))} />
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );

  if (step === "pay") {
    const choice = {
      guild_id: guildId, plan_code: plan.code, seats_tiers: tiers,
      ...(forEntity && entity ? { seats_members: members, entity_type: entity.entity_type, entity_id: entity.id } : {}),
    };
    return (
      <div className="space-y-4">
        <h2 className="font-display text-lg font-semibold">{t("joinGuild.pay.title")}</h2>
        <dl className="space-y-1 rounded-xl border border-border bg-card p-4 text-sm">
          {[
            [t("joinGuild.pay.for"), forEntity ? entity!.name : t("joinGuild.who.me.name")],
            [t("joinGuild.pay.seats"), `${total.quantity} × ${money(plan.base_amount_cents)}`],
            [t("joinGuild.pay.total"), money(total.amountCents)],
          ].map(([label, value]) => (
            <div key={label} className="flex justify-between gap-3"><dt className="text-muted-foreground">{label}</dt><dd className="break-words text-right font-medium tabular-nums">{value}</dd></div>
          ))}
        </dl>
        {forEntity && <p className="text-sm text-muted-foreground">{t("joinGuild.pay.referent", { entity: entity!.name })}</p>}
        <MembershipPayment plan={plan} choice={choice} total={total.amountCents} returnUrl={returnUrl} after={after} />
        <Button variant="ghost" size="sm" onClick={() => setStep("who")}>{t("joinGuild.back")}</Button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {plans.length > 1 && (
        <div className="space-y-1.5">
          <Label htmlFor="join-plan">{t("joinGuild.plan")}</Label>
          <select id="join-plan" className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={plan.code} onChange={(e) => setPlanCode(e.target.value)}>
            {plans.map((p) => <option key={p.code} value={p.code}>{p.label}</option>)}
          </select>
        </div>
      )}
      <p className="text-sm">
        {t(plan.billing_interval === "month" ? "joinGuild.priceMonth" : "joinGuild.priceYear", { amount: money(plan.base_amount_cents) })}
        {plan.description && <span className="block text-muted-foreground">{plan.description}</span>}
      </p>
      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-medium">{t("joinGuild.who.title")}</legend>
        {(["me", "entity"] as const).map((key) => (
          <Choice key={key} name="join-who" checked={who === key} onChange={() => setWho(key)} title={t(`joinGuild.who.${key}.name`)} hint={t(`joinGuild.who.${key}.hint`)} />
        ))}
      </fieldset>
      {who === "me" && alreadyMember && <p className="text-sm" role="status">{t("joinGuild.who.me.already")}</p>}
      {forEntity && <EntityPicker guildId={guildId} value={entity} onChange={setEntity} forOrder />}
      {taken && (
        <div className="space-y-3 rounded-xl border border-primary/40 bg-card p-4 text-sm" role="status">
          <p className="font-medium">{t(entity!.has_seats ? "joinGuild.taken.hasSeats" : "joinGuild.taken.hasReferent", { entity: entity!.name })}</p>
          <p className="text-muted-foreground">{t(active.length ? "joinGuild.taken.hintMember" : "joinGuild.taken.hint", { entity: entity!.name })}</p>
          {!entity!.has_seats && <p className="text-muted-foreground">{t("joinGuild.taken.needAdmin")}</p>}
          {!active.length && (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={onHaveCode}>{t("joinGuild.taken.code")}</Button>
              <Button size="sm" onClick={() => { setWho("me"); setEntity(null); }}>{t("joinGuild.taken.alone")}</Button>
            </div>
          )}
        </div>
      )}
      {forEntity && entity?.can_order && entity.has_seats && <p className="text-sm" role="status">{t("joinGuild.taken.addSeats", { entity: entity.name })}</p>}
      {forEntity && entity && !taken && seats("join-members", members, setMembers, t("joinGuild.seats.members", { entity: entity.name }), t(alreadyMember ? "joinGuild.seats.membersHintMember" : "joinGuild.seats.membersHint"))}
      {who && !taken && !(who === "me" && alreadyMember) && <NameField value={name} onChange={setName} />}
      {who && !taken && !(who === "me" && alreadyMember) && (
        <Button className="w-full sm:w-auto" disabled={!ready} onClick={async () => { await saveName(userId, savedName, name); setStep("pay"); }}>
          {total.ok ? t("joinGuild.continueFor", { amount: money(total.amountCents) }) : t("portal.welcome.continue")}<ArrowRight className="ml-1.5 h-4 w-4" />
        </Button>
      )}
    </div>
  );
}

/** « J'occupe un siège » : le jeton reçu. « Qui je représente » vient ensuite, si le siège est offert à un tiers. */
function SeatForm({ guildId, userId, name: savedName, initial, onDone }: { guildId: string; userId: string; name: string; initial: string; onDone: (guildId: string) => void }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [code, setCode] = useState(initial);
  const [name, setName] = useState(savedName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    await saveName(userId, savedName, name);
    const { data, error: err } = await callFunction<{ guild_id?: string }>("guild-membership-redeem", { code });
    setBusy(false);
    if (err) { setError(t(`joinGuild.seat.errors.${err.code}`, { defaultValue: t("joinGuild.seat.errors.other") })); return; }
    toast({ title: t("joinGuild.seat.done") });
    onDone(data.guild_id ?? guildId);
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="join-seat">{t("joinGuild.seat.label")}</Label>
        <Input id="join-seat" className="font-mono" value={code} maxLength={40} autoComplete="off" onChange={(e) => { setCode(e.target.value.toUpperCase()); setError(null); }} />
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      </div>
      <NameField value={name} onChange={setName} />
      <Button type="submit" disabled={busy || !code.trim() || !name.trim()}>{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{t("joinGuild.seat.submit")}</Button>
    </form>
  );
}
