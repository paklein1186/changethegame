import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ChevronRight, Inbox } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

/**
 * Les demandes à accepter ou refuser, en tête de Mon espace › Services et agenda (PA, 28/12) : elles faisaient attendre
 * quelqu'un et n'apparaissaient que dans « À traiter » ou le sous-onglet Réservations. Même règle que
 * `home_pending_actions()` : prestataire, statut PENDING ou REQUESTED.
 */
export function PendingBookingRequests({ userId }: { userId: string }) {
  const { t, i18n } = useTranslation();
  const { data: requests = [] } = useQuery({
    queryKey: ["work-pending-booking-requests", userId],
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await supabase.from("bookings")
        .select("id, requester_id, requested_date_time, start_date_time, created_at, services(title, image_url)")
        .eq("provider_user_id", userId).in("status", ["PENDING", "REQUESTED"]).eq("is_deleted", false)
        .order("created_at", { ascending: false }).limit(10);
      const rows = (data ?? []) as any[];
      const ids = [...new Set(rows.map((r) => r.requester_id))];
      const { data: people } = ids.length
        ? await supabase.from("profiles_public").select("user_id, name, avatar_url").in("user_id", ids)
        : { data: [] as any[] };
      const byId = new Map((people ?? []).map((p: any) => [p.user_id, p]));
      return rows.map((r) => ({ ...r, requester: byId.get(r.requester_id) ?? null }));
    },
  });
  if (requests.length === 0) return null;

  const when = (d: string | null) => d ? new Date(d).toLocaleString(i18n.language, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : null;

  return (
    <section aria-labelledby="work-pending-bookings" className="space-y-2">
      <h2 id="work-pending-bookings" className="flex items-center gap-2 font-display text-lg font-semibold">
        <Inbox className="h-5 w-5 text-primary" />{t("work.pendingBookings.title", { count: requests.length })}
      </h2>
      <ul className="divide-y divide-border rounded-xl border border-primary/30 bg-card">
        {requests.map((r: any) => (
          <li key={r.id}>
            <Link to={`/bookings/${r.id}`} className="flex items-center gap-3 px-3 py-2.5 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
              {r.requester?.avatar_url
                ? <img src={r.requester.avatar_url} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" loading="lazy" />
                : <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">{(r.requester?.name ?? "?").charAt(0).toUpperCase()}</span>}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{r.requester?.name ?? t("work.pendingBookings.someone")}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {[r.services?.title, when(r.start_date_time ?? r.requested_date_time)].filter(Boolean).join(" · ")}
                </span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-0.5 text-sm font-medium text-primary">{t("work.pendingBookings.answer")}<ChevronRight className="h-4 w-4" /></span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
