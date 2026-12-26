import { useParams, Link, useNavigate, useLocation } from "react-router-dom";
import { euros } from "@/lib/euros";
import { showsInternalEconomy } from "@/lib/publicEconomy";
import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { ArrowLeft, Clock, Euro, MapPin, Hash, CalendarClock, Send, Video, ChevronLeft, ChevronRight, Shield, Pencil, Trash2, Briefcase, Users } from "lucide-react";
import { useCoinsRate } from "@/hooks/useCoinsRate";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { PageShell } from "@/components/PageShell";
import { ShareLinkButton } from "@/components/ShareLinkButton";
import { BookingLinkButton } from "@/components/BookingLinkButton";
import { CommentThread } from "@/components/CommentThread";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useToast } from "@/hooks/use-toast";
import { CommentTargetType, ReportTargetType, TrustNodeType } from "@/types/enums";
import { GiveTrustButton } from "@/components/GiveTrustButton";
import { ReportButton } from "@/components/ReportButton";
import { DraftBanner } from "@/components/DraftBanner";
import { useServiceById, usePublicProfile, useGuildById, useCompanyById, useAvailabilityRules, useAvailabilityExceptions, useBookingsForProvider } from "@/hooks/useEntityQueries";
import { generateSlots, generateCallUrl, type TimeSlot } from "@/lib/slots";
import { isSkillService, proposedSlot, minProposalValue } from "@/lib/skillService";
import { notesWithTopics, serviceFormat, toggleTopic, topicFromSearch, topicsBySector } from "@/lib/serviceFormats";
import { useTopics } from "@/hooks/useSupabaseData";
import { capabilityLabel } from "@/lib/capabilityText";
import { useUnitAvailability, generateUnitSlots } from "@/hooks/useUnitAvailability";
import { supabase } from "@/integrations/supabase/client";
import { notifyBooking } from "@/lib/bookingNotification";
import { isAdmin as checkIsGlobalAdmin } from "@/lib/admin";
import { useQueryClient } from "@tanstack/react-query";
import { GuestContentGate } from "@/components/GuestContentGate";

import { XpLevelBadge } from "@/components/XpLevelBadge";
import { computeLevelFromXp } from "@/lib/xpCreditsConfig";
import { canManageServiceSync } from "@/lib/serviceOwnership";
import { TrustTab } from "@/components/trust/TrustTab";
import { useTrustSummary } from "@/hooks/useTrustSummary";
import { TrustSummaryBadge } from "@/components/trust/TrustSummaryBadge";
import { useTranslation } from "react-i18next";
import { translateTopicName } from "@/lib/entityLabels";
import { signupFor } from "@/lib/signupFor";

export default function ServiceDetail() {
  const { t, i18n } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { data: svc, isLoading } = useServiceById(id);
  const currentUser = useCurrentUser();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [bookOpen, setBookOpen] = useState(false);
  const [bookNotes, setBookNotes] = useState("");
  const [selectedSlot, setSelectedSlot] = useState<TimeSlot | null>(null);
  const [weekOffset, setWeekOffset] = useState(0);
  const [proposedAt, setProposedAt] = useState("");
  const { toCoins } = useCoinsRate();

  const { data: provider } = usePublicProfile(svc?.provider_user_id ?? undefined);
  const { data: providerTrust } = useTrustSummary("profile", svc?.provider_user_id ?? undefined);
  const { data: guild } = useGuildById(svc?.provider_guild_id ?? undefined);
  const ownerType = (svc as any)?.owner_type || "USER";
  const companyId = ownerType === "COMPANY" ? (svc as any)?.owner_id : undefined;
  const guildIdForAvail = ownerType === "GUILD" ? ((svc as any)?.owner_id || svc?.provider_guild_id) : undefined;
  const { data: company } = useCompanyById(companyId);
  const { data: rules } = useAvailabilityRules(svc?.provider_user_id ?? undefined, svc?.id);
  const { data: exceptions } = useAvailabilityExceptions(svc?.provider_user_id ?? undefined);
  const { data: providerBookings } = useBookingsForProvider(svc?.provider_user_id ?? undefined);
  // Un format (échange découverte, accompagnement) : le demandeur choisit le sujet parmi les compétences
  // confirmées de la personne (décisions de PA, 2026-12-12).
  const format = serviceFormat(svc as any);
  const location = useLocation();
  const { data: topics = [] } = useQuery({
    queryKey: ["service-format-topics", svc?.provider_user_id],
    enabled: !!format && !!svc?.provider_user_id,
    queryFn: async () => {
      // Les compétences confirmées, rangées par secteur (PA, 2026-12-13 : un seul classement, les secteurs).
      const read = (columns: string) => (supabase as any).from("capabilities").select(columns)
        .eq("owner_type", "profile").eq("owner_id", svc!.provider_user_id).eq("status", "confirmed")
        .in("category", ["SKILLS", "MENTORSHIP"]).order("label");
      const first = await read("id, label, label_i18n, sector_topic_id, sector_confirmed, is_domain");
      const { data } = first.error?.code === "42703" ? await read("id, label, label_i18n") : first;
      return ((data ?? []) as { id: string; label: string; label_i18n: Record<string, string> | null;
        sector_topic_id?: string | null; sector_confirmed?: boolean; is_domain?: boolean }[]).filter((c) => !c.is_domain);
    },
  });
  const [pickedTopics, setPickedTopics] = useState<string[] | null>(null);
  const { data: siteTopics } = useTopics();
  const sectorLabel = (id: string | null) => {
    const topic = id ? (siteTopics ?? []).find((x: any) => x.id === id) : null;
    return topic ? translateTopicName(topic.name, t) : t("capabilities.sectors.none");
  };
  const topicGroups = topicsBySector(topics);
  // Un ou plusieurs sujets (PA, 2026-12-14) : le premier choisi est le sujet de la demande, les autres sont
  // rappelés dans le message. Sans choix à l'écran, le sujet de l'adresse (`?sujet=`) vaut.
  const topicFromUrl = topicFromSearch(location.search, topics.map((c) => c.id));
  const chosenTopics = pickedTopics ?? (topicFromUrl ? [topicFromUrl] : []);
  const chosenTopic = chosenTopics[0] ?? null;
  const topicLabel = (id: string) => { const c = topics.find((x) => x.id === id); return c ? capabilityLabel(c, i18n.language) : ""; };
  const topicPicker = (selectable: boolean) => (
    <div className="space-y-3">
      {topicGroups.map((g) => (
        <div key={g.sectorId ?? "none"} role="group" aria-label={sectorLabel(g.sectorId)}>
          {!(topicGroups.length === 1 && g.sectorId === null) && (
            <p className="mb-1.5 text-xs font-semibold text-foreground/80">{sectorLabel(g.sectorId)}</p>
          )}
          <div className="flex flex-wrap gap-1.5">
            {g.topics.map((c) => {
              const on = chosenTopics.includes(c.id);
              const look = `rounded-full border px-2.5 py-0.5 text-[11px] ${on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-foreground"}`;
              return selectable ? (
                <button key={c.id} type="button" aria-pressed={on} onClick={() => setPickedTopics(toggleTopic(chosenTopics, c.id))}
                  className={`${look} transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}>
                  {capabilityLabel(c, i18n.language)}
                </button>
              ) : <span key={c.id} className={look}>{capabilityLabel(c, i18n.language)}</span>;
            })}
          </div>
        </div>
      ))}
    </div>
  );
  const { data: unitAvailability } = useUnitAvailability(
    ownerType === "GUILD" ? "GUILD" : ownerType === "COMPANY" ? "COMPANY" : "",
    guildIdForAvail || companyId || undefined
  );

  // Fetch unit bookings for slot conflict checking
  const unitId = guildIdForAvail || companyId;
  const { data: unitBookingsData } = useQuery({
    queryKey: ["bookings-for-unit", unitId],
    queryFn: async () => {
      if (!unitId) return [];
      // Fetch bookings for services owned by this unit
      const { data, error } = await supabase
        .from("bookings")
        .select("start_date_time, end_date_time, status, service_id")
        .eq("is_deleted", false);
      if (error) throw error;
      return data || [];
    },
    enabled: !!unitId && (ownerType === "GUILD" || ownerType === "COMPANY"),
  });

  const providerUserId = svc?.provider_user_id;
  // Fetch provider's calendar busy events (only from enabled subcalendars)
  const providerIdForBusy = providerUserId || null;
  const { data: providerBusyEvents = [] } = useQuery({
    queryKey: ["provider-calendar-busy", providerIdForBusy],
    queryFn: async () => {
      if (!providerIdForBusy) return [];

      const { data, error } = await (supabase.rpc as any)("get_provider_busy_slots", { _provider_id: providerIdForBusy });
      if (error) {
        console.error("Failed to fetch provider busy slots:", error);
        return [];
      }
      return (data ?? []) as { start_at: string; end_at: string }[];
    },
    enabled: !!providerIdForBusy,
    staleTime: 30_000,
    refetchOnMount: "always",
  });

  const svcTopics = (svc as any)?.service_topics?.map((st: any) => st.topics).filter(Boolean) || [];
  const svcTerrs = (svc as any)?.service_territories?.map((st: any) => st.territories).filter(Boolean) || [];
  const guildMemberRole = guild ? ((guild as any).guild_members || []).find((gm: any) => gm.user_id === currentUser.id)?.role : null;
  const canManage = svc ? canManageServiceSync(currentUser.id, currentUser.email, svc as any, guildMemberRole) : false;
  const isOwnService = canManage;

  const isUnitService = ownerType === "GUILD" || ownerType === "COMPANY";

  const slots = useMemo(() => {
    if (!svc?.duration_minutes) return [];
    const start = new Date(); start.setDate(start.getDate() + weekOffset * 7);
    const end = new Date(start); end.setDate(end.getDate() + 6);

    if (isUnitService) {
      return generateUnitSlots(
        unitAvailability ?? null,
        svc.duration_minutes,
        start.toISOString().split("T")[0],
        end.toISOString().split("T")[0],
        (unitBookingsData || []).map((b: any) => ({ start_date_time: b.start_date_time, end_date_time: b.end_date_time, status: b.status })),
        providerBusyEvents.map((e: any) => ({ start_at: e.start_at, end_at: e.end_at })),
      );
    }

    if (!providerUserId || !rules) return [];
    return generateSlots(
      rules.map((r: any) => ({ id: r.id, weekday: r.weekday, startTime: r.start_time, endTime: r.end_time, timezone: r.timezone, isActive: r.is_active, serviceId: r.service_id, providerUserId: r.provider_user_id, createdAt: r.created_at, updatedAt: r.updated_at })),
      (exceptions || []).map((e: any) => ({ id: e.id, date: e.date, isAvailable: e.is_available, startTime: e.start_time, endTime: e.end_time, providerUserId: e.provider_user_id, createdAt: e.created_at })),
      (providerBookings || []).map((b: any) => ({ startDateTime: b.start_date_time, endDateTime: b.end_date_time, status: b.status } as any)),
      svc.duration_minutes,
      start.toISOString().split("T")[0],
      end.toISOString().split("T")[0],
      svc.id,
      providerBusyEvents.map((e: any) => ({ start_at: e.start_at, end_at: e.end_at })),
    );
  }, [providerUserId, svc?.id, svc?.duration_minutes, weekOffset, rules, exceptions, providerBookings, isUnitService, unitAvailability, unitBookingsData, providerBusyEvents]);

  const slotsByDate = useMemo(() => {
    const groups: Record<string, TimeSlot[]> = {};
    for (const slot of slots) { const date = slot.startDateTime.split("T")[0]; if (!groups[date]) groups[date] = []; groups[date].push(slot); }
    return groups;
  }, [slots]);

  if (isLoading) return <PageShell><p>{t("uiServiceDetail.loading")}</p></PageShell>;
  if (!svc) return <PageShell><p>{t("uiServiceDetail.serviceNotFound")}</p></PageShell>;
  if (svc.is_deleted && !checkIsGlobalAdmin(currentUser.email)) return <PageShell><p>{t("uiServiceDetail.thisServiceHasBeenRemoved")}</p></PageShell>;
  if (svc.is_draft && !isOwnService && !checkIsGlobalAdmin(currentUser.email)) return <PageShell><p>{t("uiServiceDetail.serviceNotFound")}</p></PageShell>;

  const isFree = !svc.price_amount || svc.price_amount === 0;
  const svcType = (svc as any).service_type || "online_call";
  // A service born from a skill: every request waits for the person's answer, and until they set their
  // availability the requester proposes a time freely (the database enforces both).
  const fromSkill = isSkillService(svc);
  const requiresApproval = fromSkill || svcType === "service_mission" || svcType === "event_attendance";
  const openCalendar = fromSkill && !isUnitService && rules !== undefined && rules.length === 0;
  const chosenSlot: TimeSlot | null = openCalendar ? proposedSlot(proposedAt, svc.duration_minutes) : selectedSlot;

  const createBooking = async () => {
    const selectedSlot = chosenSlot;
    if (!selectedSlot) { toast({ title: t(openCalendar ? "skillServices.pickATime" : "uiServiceDetail.pleaseSelectATimeSlot"), variant: "destructive" }); return; }
    // Sans compte : l'inscription, puis retour sur ce service, au lieu d'un toast d'erreur.
    if (!currentUser.id) { navigate(signupFor(`/services/${svc.id}`)); return; }
    // For online_call free services, auto-confirm. For mission/event, always require approval.
    const autoConfirm = isFree && !requiresApproval;
    const callUrl = autoConfirm ? generateCallUrl(`bk-${Date.now()}`, svc.online_location_type as any) : undefined;
    const bookingPayload: any = {
      service_id: svc.id, requester_id: currentUser.id,
      provider_user_id: svc.provider_user_id || null,
      provider_guild_id: svc.provider_guild_id || (ownerType === "GUILD" ? (svc as any).owner_id : null),
      company_id: ownerType === "COMPANY" ? (svc as any).owner_id : null,
      start_date_time: selectedSlot.startDateTime, end_date_time: selectedSlot.endDateTime,
      status: autoConfirm ? "CONFIRMED" : "PENDING",
      payment_status: isFree ? "NOT_REQUIRED" : "PENDING",
      amount: svc.price_amount || 0, currency: svc.price_currency,
      notes: notesWithTopics(bookNotes, format ? chosenTopics.slice(1).map(topicLabel).filter(Boolean) : [], t("serviceFormats.alsoTopics")),
      call_url: callUrl,
      ...(format && chosenTopic ? { topic_capability_id: chosenTopic } : {}),
    };
    const { data: newBooking, error } = await supabase.from("bookings").insert(bookingPayload).select("id").single();
    if (error || !newBooking) { toast({ title: t("uiServiceDetail.failedToBook"), description: error?.message || t("uiServiceDetail.thisSlotMayNoLongerBe"), variant: "destructive" }); return; }
    setBookOpen(false); setBookNotes(""); setPickedTopics(null); setSelectedSlot(null); setWeekOffset(0); setProposedAt("");
    queryClient.invalidateQueries({ queryKey: ["bookings-for-provider"] });
    queryClient.invalidateQueries({ queryKey: ["bookings-for-unit"] });
    queryClient.invalidateQueries({ queryKey: ["my-bookings"] });

    // For paid bookings, redirect to Stripe Checkout (but still send notifications below)
    let redirectedToCheckout = false;
    if (!isFree && !requiresApproval) {
      try {
        const { data: checkoutData, error: checkoutErr } = await supabase.functions.invoke("booking-checkout", {
          body: { bookingId: newBooking.id },
        });
        if (checkoutErr || !checkoutData?.url) {
          toast({ title: t("uiServiceDetail.bookingCreated"), description: t("uiServiceDetail.paymentLinkCouldNotBeGenerated") });
        } else {
          window.open(checkoutData.url, "_blank");
          toast({ title: t("uiServiceDetail.bookingCreatedCompletePaymentInThe") });
          redirectedToCheckout = true;
        }
      } catch {
        toast({ title: t("uiServiceDetail.bookingCreated"), description: t("uiServiceDetail.paymentLinkCouldNotBeGenerated2") });
      }
    }

    // Prestataire, admins de l'unité et récapitulatif du demandeur : calculés par la base.
    await notifyBooking(newBooking.id, "requested");

    if (autoConfirm) {
      toast({ title: t("uiServiceDetail.sessionConfirmed"), description: t("uiServiceDetail.youCanJoinViaTheCall") });
    } else if (fromSkill) {
      toast({ title: t("skillServices.requestSent"), description: t("skillServices.requestSentHint", { name: provider?.name || "" }) });
    } else if (requiresApproval) {
      toast({ title: t("uiServiceDetail.requestSubmitted"), description: t("uiServiceDetail.anAdminWillReviewAndValidate") });
    } else {
      toast({ title: t("uiServiceDetail.bookingRequestSent"), description: `${provider?.name || "The provider"} will be notified. You'll hear back soon.` });
    }
    navigate(`/bookings/${newBooking.id}`);
  };

  const weekStart = new Date(); weekStart.setDate(weekStart.getDate() + weekOffset * 7);
  const weekEnd = new Date(weekStart); weekEnd.setDate(weekEnd.getDate() + 6);
  const fmtDate = (d: Date) => d.toLocaleDateString("en-GB", { month: "short", day: "numeric" });

  return (
    <PageShell>
      <Button variant="ghost" size="sm" onClick={() => navigate(-1)} className="mb-4">
        <ArrowLeft className="h-4 w-4 mr-1" /> {t("uiServiceDetail.back")}
      </Button>

      {svc.is_draft && <DraftBanner />}

      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
        {svc.image_url && (
          <div className="w-full h-48 md:h-64 rounded-xl overflow-hidden mb-6">
            <img src={svc.image_url} alt="" className="w-full h-full object-cover" />
          </div>
        )}

        <h1 className="font-display text-3xl font-bold mb-2">{svc.title}</h1>

        <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground mb-4">
          {ownerType === "GUILD" && guild ? (
            <Link to={`/guilds/${guild.id}`} className="flex items-center gap-2 hover:text-primary transition-colors">
              <Shield className="h-4 w-4 text-primary" />
              {guild.logo_url && <img src={guild.logo_url} className="h-6 w-6 rounded" alt="" />}
              <span className="font-medium">{t("uiServiceDetail.offeredBy")} <span className="text-foreground">{guild.name}</span></span>
            </Link>
          ) : ownerType === "COMPANY" && company ? (
            <Link to={`/companies/${(company as any).id}`} className="flex items-center gap-2 hover:text-primary transition-colors">
              <Shield className="h-4 w-4 text-primary" />
              {(company as any).logo_url && <img src={(company as any).logo_url} className="h-6 w-6 rounded" alt="" />}
              <span className="font-medium">{t("uiServiceDetail.offeredBy")} <span className="text-foreground">{(company as any).name}</span></span>
            </Link>
          ) : provider ? (
            <Link to={`/users/${provider.user_id}`} className="flex items-center gap-2 hover:text-primary transition-colors">
              <Avatar className="h-6 w-6"><AvatarImage src={provider.avatar_url ?? undefined} /><AvatarFallback>{provider.name?.[0]}</AvatarFallback></Avatar>
              <span className="font-medium">{t("uiServiceDetail.offeredBy")} <span className="text-foreground">{provider.name}</span></span>
              {provider.xp != null && <XpLevelBadge level={computeLevelFromXp(provider.xp)} compact />}
              <TrustSummaryBadge summary={providerTrust} variant="compact" />
            </Link>
          ) : null}
          {svc.duration_minutes && <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> {svc.duration_minutes} min</span>}
          {svc.price_amount != null && (
            <>
              {/* Un visiteur voit le prix en euros ; les Coins restent aux personnes connectées (décision de PA du 26/12). */}
              <Badge variant="outline" className="font-medium">
                {svc.price_amount === 0 ? t("uiServiceDetail.free") : showsInternalEconomy({ signedIn: !!currentUser.id }) ? `${toCoins(svc.price_amount).toLocaleString()} Coins` : euros(svc.price_amount)}
              </Badge>
              {svc.price_amount > 0 && showsInternalEconomy({ signedIn: !!currentUser.id }) && <span className="text-[11px] text-muted-foreground">≈ {euros(svc.price_amount)}</span>}
            </>
          )}
          {(svc as any).service_type === "service_mission" && <Badge variant="outline" className="text-xs"><Briefcase className="h-3 w-3 mr-1" />{t("uiServiceDetail.mission")}</Badge>}
          {(svc as any).service_type === "event_attendance" && <Badge variant="outline" className="text-xs"><Users className="h-3 w-3 mr-1" />{t("uiServiceDetail.event")}</Badge>}
          {(svc as any).service_type === "online_call" && svc.online_location_type && <Badge variant="outline" className="text-xs"><Video className="h-3 w-3 mr-1" />{svc.online_location_type}</Badge>}
          {(svc as any).location_text && <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" /> {(svc as any).location_text}</span>}
        </div>

        {svc.description && (
          <div className="rounded-xl border border-border bg-card/50 p-5 w-full max-w-5xl mb-4">
            <GuestContentGate blur previewText={svc.description} previewSentences={3}>
              <p className="text-sm text-foreground/80 leading-relaxed whitespace-pre-line">{svc.description}</p>
            </GuestContentGate>
          </div>
        )}
        <div className="flex flex-wrap gap-1.5 mb-4">
          {svcTopics.map((topic: any) => <Badge key={topic.id} variant="secondary"><Hash className="h-3 w-3 mr-0.5" />{translateTopicName(topic.name, t)}</Badge>)}
          {svcTerrs.map((t: any) => <Badge key={t.id} variant="outline"><MapPin className="h-3 w-3 mr-0.5" />{t.name}</Badge>)}
        </div>
        <div className="flex flex-wrap gap-2 mb-6">
          <ShareLinkButton entityType="service" entityId={svc.id} entityName={svc.title} />
          <GiveTrustButton targetNodeType={TrustNodeType.SERVICE} targetNodeId={svc.id} targetName={svc.title} />
          <BookingLinkButton serviceId={svc.id} serviceName={svc.title} />
          <ReportButton targetType={ReportTargetType.SERVICE} targetId={svc.id} />
          {canManage && (
            <>
              <Button size="sm" variant="outline" asChild><Link to={`/services/${svc.id}/edit`}><Pencil className="h-3.5 w-3.5 mr-1" /> {t("uiServiceDetail.edit")}</Link></Button>
              <Button size="sm" variant="ghost" className="text-destructive" onClick={async () => {
                const { error } = await supabase.from("services").update({ is_deleted: true, deleted_at: new Date().toISOString() }).eq("id", svc.id);
                if (!error) { toast({ title: t("uiServiceDetail.serviceDeleted") }); navigate(-1); }
              }}><Trash2 className="h-3.5 w-3.5 mr-1" /> {t("uiServiceDetail.delete")}</Button>
            </>
          )}
        </div>

        {isOwnService && format === "accompagnement" && (svc.is_draft || svc.is_active === false) && (
          <div className="rounded-xl border border-dashed border-border p-3 text-sm space-y-2">
            <p className="text-muted-foreground">{t("serviceFormats.accompanimentOff")}</p>
            <Button size="sm" variant="outline" asChild><Link to={`/services/${svc.id}/edit`}>{t("serviceFormats.setPrice")}</Link></Button>
          </div>
        )}
        {format && topics.length > 0 && (
          <section className="mb-4 max-w-5xl rounded-xl border border-border bg-card/50 p-4" aria-labelledby="service-topics-title">
            <h3 id="service-topics-title" className="mb-3 text-sm font-medium">
              {t(isOwnService ? "serviceFormats.topics" : "serviceFormats.pickTopics")}
            </h3>
            {topicPicker(!isOwnService)}
            {!isOwnService && chosenTopics.length > 0 && (
              <p className="mt-3 text-xs text-muted-foreground" aria-live="polite">{t("serviceFormats.chosen", { count: chosenTopics.length })}</p>
            )}
          </section>
        )}
        {!isOwnService && svc.is_active === false && (
          <p className="text-sm text-muted-foreground">{t("skillServices.paused")}</p>
        )}
        {!isOwnService && svc.is_active !== false && (
          <Dialog open={bookOpen} onOpenChange={o => { setBookOpen(o); if (!o) { setSelectedSlot(null); setWeekOffset(0); } }}>
            <DialogTrigger asChild><Button><CalendarClock className="h-4 w-4 mr-1" /> {svcType === "online_call" ? t("uiServiceDetail.bookASession") : svcType === "event_attendance" ? t("uiServiceDetail.register") : t("uiServiceDetail.requestThisService")}</Button></DialogTrigger>
            <DialogContent className="max-w-lg">
              <DialogHeader><DialogTitle>{t("uiServiceDetail.book")} {svc.title}</DialogTitle></DialogHeader>
              <div className="space-y-4 mt-2">
                {openCalendar ? (
                  <div className="space-y-2">
                    <p className="text-sm text-muted-foreground">{t("skillServices.openCalendarHint", { name: provider?.name || "" })}</p>
                    <label className="text-sm font-medium block" htmlFor="proposed-at">{t("skillServices.proposeATime")}</label>
                    <Input id="proposed-at" type="datetime-local" value={proposedAt} min={minProposalValue()} onChange={(e) => setProposedAt(e.target.value)} />
                  </div>
                ) : (<>
                {fromSkill && <p className="text-sm text-muted-foreground">{t("skillServices.reviewHint", { name: provider?.name || "" })}</p>}
                <div className="flex items-center justify-between">
                  <Button variant="ghost" size="icon" disabled={weekOffset === 0} onClick={() => setWeekOffset(w => w - 1)}><ChevronLeft className="h-4 w-4" /></Button>
                  <span className="text-sm font-medium">{fmtDate(weekStart)} – {fmtDate(weekEnd)}</span>
                  <Button variant="ghost" size="icon" disabled={weekOffset >= 3} onClick={() => setWeekOffset(w => w + 1)}><ChevronRight className="h-4 w-4" /></Button>
                </div>
                {(providerUserId || isUnitService) ? (
                  Object.keys(slotsByDate).length === 0 ? <p className="text-sm text-muted-foreground text-center py-4">{t("uiServiceDetail.noAvailableSlotsThisWeek")}</p> : (
                    <div className="max-h-[280px] overflow-y-auto space-y-3">
                      {Object.entries(slotsByDate).map(([date, daySlots]) => (
                        <div key={date}>
                          <p className="text-xs font-semibold text-muted-foreground mb-1.5">{new Date(date).toLocaleDateString("en-GB", { weekday: "long", month: "short", day: "numeric" })}</p>
                          <div className="flex flex-wrap gap-1.5">{daySlots.map(slot => <Button key={slot.startDateTime} size="sm" variant={selectedSlot?.startDateTime === slot.startDateTime ? "default" : "outline"} className="text-xs" onClick={() => setSelectedSlot(slot)}>{slot.label}</Button>)}</div>
                        </div>
                      ))}
                    </div>
                  )
                ) : <p className="text-sm text-muted-foreground">{t("uiServiceDetail.serviceAvailabilityNotConfigured")}</p>}
                </>)}
                {format && topics.length > 0 && (
                  <div>
                    <p className="text-sm font-medium mb-1">{t("serviceFormats.topic")}</p>
                    <p className="mb-2 text-xs text-muted-foreground">
                      {chosenTopics.length ? t("serviceFormats.chosen", { count: chosenTopics.length }) : t("serviceFormats.topicFree")}
                    </p>
                    <div className="max-h-48 overflow-y-auto rounded-md border border-border p-2">{topicPicker(true)}</div>
                  </div>
                )}
                <div><label className="text-sm font-medium mb-1 block">{t("uiServiceDetail.notesOptional")}</label><Textarea value={bookNotes} onChange={e => setBookNotes(e.target.value)} maxLength={500} className="resize-none" /></div>
                <Button onClick={createBooking} className="w-full" disabled={!chosenSlot}><Send className="h-4 w-4 mr-1" />{requiresApproval ? (isFree ? t("uiServiceDetail.submitRequestFree") : t("uiServiceDetail.submitRequestCoins", { coins: toCoins(svc.price_amount).toLocaleString() })) : isFree ? t("uiServiceDetail.confirmFree") : t("uiServiceDetail.bookAndPayCoins", { coins: toCoins(svc.price_amount).toLocaleString() })}</Button>
              </div>
            </DialogContent>
          </Dialog>
        )}

        <div className="mt-8 pt-6 border-t border-border">
          <h3 className="font-display font-semibold mb-4 flex items-center gap-2"><Shield className="h-5 w-5" /> {t("uiServiceDetail.trust")}</h3>
          <TrustTab nodeType={TrustNodeType.SERVICE} nodeId={svc.id} />
        </div>

        <div className="mt-8 pt-6 border-t border-border">
          <h3 className="font-display font-semibold mb-4">{t("uiServiceDetail.discussion")}</h3>
          <CommentThread targetType={CommentTargetType.SERVICE} targetId={svc.id} />
        </div>
      </motion.div>
    </PageShell>
  );
}
