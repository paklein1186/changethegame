import { useTranslation } from "react-i18next";
import { useParams, Link, useNavigate } from "react-router-dom";
import {
  CalendarClock, Video, ExternalLink, ArrowLeft,
  ShieldAlert, FileQuestion, CalendarPlus, Check, X, CalendarRange,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PageShell } from "@/components/PageShell";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useUserRoles } from "@/lib/admin";
import { useBookingById, useUpdateBookingStatus, useAvailabilityRules } from "@/hooks/useEntityQueries";
import { useToast } from "@/hooks/use-toast";
import { notifyBooking } from "@/lib/bookingNotification";
import { isSkillService } from "@/lib/skillService";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { capabilityLabel } from "@/lib/capabilityText";

const statusColors: Record<string, string> = {
  PENDING: "bg-warning/10 text-warning",
  REQUESTED: "bg-warning/10 text-warning",
  PENDING_PAYMENT: "bg-amber-500/10 text-amber-600",
  CONFIRMED: "bg-primary/10 text-primary",
  ACCEPTED: "bg-primary/10 text-primary",
  DECLINED: "bg-destructive/10 text-destructive",
  COMPLETED: "bg-emerald-500/10 text-emerald-600",
  CANCELLED: "bg-muted text-muted-foreground",
};

export default function BookingDetail() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const currentUser = useCurrentUser();
  const { data: booking, isLoading, error } = useBookingById(id);
  const { isAdmin: userIsAdmin } = useUserRoles(currentUser.id);
  const { toast } = useToast();
  const updateStatus = useUpdateBookingStatus();
  const bookingService = (booking?.services ?? null) as unknown as { id: string; source_capability_id?: string | null; format?: string | null } | null;
  // Le sujet choisi sur un format (échange découverte, accompagnement).
  const topicId = (booking as any)?.topic_capability_id as string | null | undefined;
  const { data: topic } = useQuery({
    queryKey: ["booking-topic", topicId],
    enabled: !!topicId,
    queryFn: async () => {
      const { data } = await (supabase as any).from("capabilities").select("id, label, label_i18n").eq("id", topicId).maybeSingle();
      return data as { label: string; label_i18n: Record<string, string> | null } | null;
    },
  });
  const providerIsMe = !!booking && currentUser.id === booking.provider_user_id;
  // The person behind a skill service has no availability yet: invite them to set it from their first request.
  const { data: myRules } = useAvailabilityRules(providerIsMe && isSkillService(bookingService) ? currentUser.id : undefined, bookingService?.id);

  if (isLoading) return <PageShell><p className="text-muted-foreground">{t("uiBookingDetail.loading")}</p></PageShell>;

  if (!booking || error) {
    return (
      <PageShell>
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <FileQuestion className="h-16 w-16 text-muted-foreground mb-4" />
          <h1 className="font-display text-2xl font-bold mb-2">{t("uiBookingDetail.bookingNotFound")}</h1>
          <p className="text-muted-foreground mb-6">{t("uiBookingDetail.thisBookingDoesnTExistOr")}</p>
          <Button variant="outline" asChild>
            <Link to="/work"><ArrowLeft className="h-4 w-4 mr-1" /> {t("uiBookingDetail.backToWork")}</Link>
          </Button>
        </div>
      </PageShell>
    );
  }

  const isRequester = currentUser.id === booking.requester_id;
  const isProviderUser = currentUser.id === booking.provider_user_id;
  const hasAccess = isRequester || isProviderUser || userIsAdmin;

  if (!hasAccess) {
    return (
      <PageShell>
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <ShieldAlert className="h-16 w-16 text-destructive mb-4" />
          <h1 className="font-display text-2xl font-bold mb-2">{t("uiBookingDetail.accessDenied")}</h1>
          <p className="text-muted-foreground mb-6">{t("uiBookingDetail.youDonTHavePermissionTo")}</p>
          <Button variant="outline" asChild>
            <Link to="/work"><ArrowLeft className="h-4 w-4 mr-1" /> {t("uiBookingDetail.backToWork")}</Link>
          </Button>
        </div>
      </PageShell>
    );
  }

  const service = booking.services as any;
  const isConfirmed = booking.status === "CONFIRMED" || booking.status === "ACCEPTED";
  const awaitingMyAnswer = isProviderUser && (booking.status === "PENDING" || booking.status === "REQUESTED");
  const answer = (status: "ACCEPTED" | "DECLINED") => {
    updateStatus.mutate({ bookingId: booking.id, status }, {
      onSuccess: async () => {
        toast({ title: t(status === "ACCEPTED" ? "skillServices.accepted" : "skillServices.declined") });
        // Le demandeur est prévenu par la base (notify_booking), dans sa langue.
        await notifyBooking(booking.id, status === "ACCEPTED" ? "accepted" : "declined");
      },
      onError: () => toast({ title: t("skillServices.answerFailed"), variant: "destructive" }),
    });
  };
  const effectiveCallUrl = booking.call_url || (isConfirmed ? `https://8x8.vc/gamechanger-${booking.id}` : undefined);

  return (
    <PageShell>
      <div className="max-w-2xl mx-auto">
        <Button variant="ghost" size="sm" onClick={() => navigate(-1)} className="mb-4">
          <ArrowLeft className="h-4 w-4 mr-1" /> {t("uiBookingDetail.back")}
        </Button>

        <div className="flex items-start justify-between mb-6">
          <div>
            <h1 className="font-display text-2xl font-bold flex items-center gap-2">
              <CalendarClock className="h-6 w-6 text-primary" /> {t("uiBookingDetail.bookingDetails")}
            </h1>
          </div>
          <Badge className={`${statusColors[booking.status] || ""} border-0 capitalize text-sm px-3 py-1`}>
            {booking.status.toLowerCase().replace(/_/g, " ")}
          </Badge>
        </div>

        {awaitingMyAnswer && (
          <section className="rounded-xl border border-primary/40 bg-primary/5 p-5 mb-4">
            <h2 className="font-display font-semibold mb-1">{t("skillServices.answerTitle")}</h2>
            <p className="text-sm text-muted-foreground mb-3">{t("skillServices.answerHint")}</p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => answer("ACCEPTED")} disabled={updateStatus.isPending}><Check className="h-4 w-4 mr-1" /> {t("skillServices.accept")}</Button>
              <Button variant="outline" onClick={() => answer("DECLINED")} disabled={updateStatus.isPending}><X className="h-4 w-4 mr-1" /> {t("skillServices.decline")}</Button>
            </div>
          </section>
        )}

        {isProviderUser && isSkillService(bookingService) && myRules !== undefined && myRules.length === 0 && (
          <section className="rounded-xl border border-border bg-card p-5 mb-4">
            <h2 className="font-display font-semibold mb-1 flex items-center gap-2"><CalendarRange className="h-4 w-4 text-primary" /> {t("skillServices.setAvailabilityTitle")}</h2>
            <p className="text-sm text-muted-foreground mb-3">{t("skillServices.setAvailabilityHint")}</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" asChild><Link to="/me/availability">{t("skillServices.setAvailability")}</Link></Button>
              <Button variant="ghost" size="sm" asChild><Link to={`/services/${bookingService!.id}/edit`}>{t("skillServices.editService")}</Link></Button>
            </div>
          </section>
        )}

        <section className="rounded-xl border border-border bg-card p-5 mb-4">
          <h2 className="text-xs font-semibold uppercase text-muted-foreground mb-2">{t("uiBookingDetail.service")}</h2>
          {service ? (
            <Link to={`/services/${service.id}`} className="font-display text-lg font-semibold hover:text-primary transition-colors">
              {service.title}
            </Link>
          ) : (
            <span className="text-muted-foreground">{t("uiBookingDetail.unknownService")}</span>
          )}
          {service?.description && <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{service.description}</p>}
        </section>

        <section className="rounded-xl border border-border bg-card p-5 mb-4">
          <h2 className="text-xs font-semibold uppercase text-muted-foreground mb-2">{t("uiBookingDetail.dateTime")}</h2>
          {booking.start_date_time ? (
            <p className="text-sm">
              📅 {new Date(booking.start_date_time).toLocaleString()}
              {booking.end_date_time && <> — {new Date(booking.end_date_time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</>}
            </p>
          ) : booking.requested_date_time ? (
            <p className="text-sm text-muted-foreground">{t("uiBookingDetail.preferred")} {new Date(booking.requested_date_time).toLocaleString()}</p>
          ) : (
            <p className="text-sm text-muted-foreground">{t("uiBookingDetail.noDateSet")}</p>
          )}
        </section>

        {booking.amount != null && booking.amount > 0 && (
          <section className="rounded-xl border border-border bg-card p-5 mb-4">
            <h2 className="text-xs font-semibold uppercase text-muted-foreground mb-2">{t("uiBookingDetail.payment")}</h2>
            <p className="text-sm">
              🟩 {Math.round(booking.amount / 0.04).toLocaleString()} {t("uiBookingDetail.coins")}{booking.amount}) — <span className="capitalize">{booking.payment_status?.toLowerCase().replace(/_/g, " ") || "N/A"}</span>
            </p>
          </section>
        )}

        {topic && (
          <section className="rounded-xl border border-border bg-card p-5 mb-4">
            <h2 className="text-xs font-semibold uppercase text-muted-foreground mb-2">{t("serviceFormats.topic")}</h2>
            <p className="text-sm">{capabilityLabel(topic, i18n.language)}</p>
          </section>
        )}

        {booking.notes && (
          <section className="rounded-xl border border-border bg-card p-5 mb-4">
            <h2 className="text-xs font-semibold uppercase text-muted-foreground mb-2">{t("uiBookingDetail.notes")}</h2>
            <p className="text-sm text-muted-foreground">{booking.notes}</p>
          </section>
        )}

        <section className="rounded-xl border border-border bg-card p-5 mb-4">
          <h2 className="text-xs font-semibold uppercase text-muted-foreground mb-3">{t("uiBookingDetail.session")}</h2>
          <div className="flex flex-wrap gap-3">
            {isConfirmed ? (
              <>
                <Button asChild>
                  <Link to={`/call/${booking.id}`}>
                    <Video className="h-4 w-4 mr-2" /> {t("uiBookingDetail.joinCallRoom")}
                  </Link>
                </Button>
                {effectiveCallUrl && (
                  <Button variant="outline" asChild>
                    <a href={effectiveCallUrl} target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="h-4 w-4 mr-2" /> {t("uiBookingDetail.openInJitsi")}
                    </a>
                  </Button>
                )}
              </>
            ) : (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button disabled><Video className="h-4 w-4 mr-2" /> {t("uiBookingDetail.joinCall")}</Button>
                </TooltipTrigger>
                <TooltipContent>{t("uiBookingDetail.callLinkWillBeAvailableOnce")}</TooltipContent>
              </Tooltip>
            )}
          </div>
        </section>
      </div>
    </PageShell>
  );
}
