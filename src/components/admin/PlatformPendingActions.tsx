import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { enUS, fr } from "date-fns/locale";
import { AlertTriangle, CheckCircle2, ClipboardList, CreditCard, Flag, KeyRound, Lightbulb, Quote, Scale, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { groupPending, needsDecision, PENDING_KIND_LINKS, type PendingKind, type PlatformPendingItem } from "@/lib/platformPending";

const ICONS: Record<PendingKind, typeof Flag> = {
  claim: KeyRound,
  company_claim: KeyRound,
  report: Flag,
  excerpt_report: Quote,
  distribution_concern: Scale,
  payment_failed: CreditCard,
  idea: Lightbulb,
  new_user: UserPlus,
};

const QUERY_KEY = ["platform-pending-actions"];

/** Fiche importée (decide_guild_claim) ou fiche d'acteur sans gestionnaire (decide_company_claim). */
function ClaimActions({ item, kind }: { item: PlatformPendingItem; kind: "claim" | "company_claim" }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const decide = async (accept: boolean) => {
    setBusy(true);
    const { error } = await (supabase as any).rpc(kind === "claim" ? "decide_guild_claim" : "decide_company_claim", { p_id: item.item_id, p_accept: accept });
    setBusy(false);
    if (error) { toast.error(t("uiAdminPending.claimFailed")); return; }
    toast.success(t(accept ? "uiAdminPending.claimAccepted" : "uiAdminPending.claimRefused", { name: item.title }));
    qc.invalidateQueries({ queryKey: QUERY_KEY });
  };
  return (
    <div className="flex shrink-0 gap-1.5">
      <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={busy} onClick={() => decide(false)}>{t("uiAdminPending.refuse")}</Button>
      <Button size="sm" className="h-7 px-2 text-xs" disabled={busy} onClick={() => decide(true)}>{t("uiAdminPending.accept")}</Button>
    </div>
  );
}

function ItemRow({ kind, item }: { kind: PendingKind; item: PlatformPendingItem }) {
  const { t, i18n } = useTranslation();
  const ago = formatDistanceToNow(new Date(item.created_at), { addSuffix: true, locale: i18n.language.startsWith("fr") ? fr : enUS });
  const detail = kind === "payment_failed"
    ? t("uiAdminPending.paymentCount", { count: Number(item.detail) || 1 })
    : kind === "report" && item.detail ? t("uiAdminPending.target", { type: item.detail }) : item.detail;
  return (
    <li className="flex items-center gap-3 py-2.5">
      <Link to={item.link} className="min-w-0 flex-1 group">
        <p className="truncate text-sm font-medium text-foreground group-hover:text-primary">{item.title}</p>
        <p className="truncate text-xs text-muted-foreground">
          {[detail, ago].filter(Boolean).join(" · ")}
        </p>
      </Link>
      {item.severity === "high" && <Badge variant="destructive" className="shrink-0 text-[10px]">{t("uiAdminPending.severityHigh")}</Badge>}
      {(kind === "claim" || kind === "company_claim") && <ClaimActions item={item} kind={kind} />}
    </li>
  );
}

/**
 * Accueil de l'administration : ce qui attend une décision de la plateforme (revendications, signalements, extraits,
 * répartitions contestées, paiements en échec, idées), puis les inscriptions de la semaine. Une seule requête.
 */
export function PlatformPendingActions() {
  const { t } = useTranslation();
  const { data = [], isLoading, isError } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("platform_pending_actions");
      if (error) throw error;
      return (data ?? []) as PlatformPendingItem[];
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
  const groups = groupPending(data);
  const waiting = groups.filter((g) => needsDecision(g.kind)).reduce((n, g) => n + g.total, 0);

  return (
    <section aria-labelledby="platform-pending-title" className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="platform-pending-title" className="flex items-center gap-2 font-display text-lg font-semibold">
          <ClipboardList className="h-5 w-5 text-primary" />{t("uiAdminPending.title")}
          {waiting > 0 && <Badge className="ml-1 tabular-nums">{waiting}</Badge>}
        </h2>
      </div>
      {isLoading ? (
        <div className="h-28 animate-pulse rounded-xl bg-muted/50" />
      ) : isError ? (
        <p className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          <AlertTriangle className="h-4 w-4 shrink-0" />{t("uiAdminPending.loadFailed")}
        </p>
      ) : waiting === 0 && groups.length === 0 ? (
        <p className="flex items-center gap-2 rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />{t("uiAdminPending.empty")}
        </p>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {waiting === 0 && (
            <p className="flex items-center gap-2 rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground lg:col-span-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />{t("uiAdminPending.empty")}
            </p>
          )}
          {groups.map((g) => {
            const Icon = ICONS[g.kind];
            const more = PENDING_KIND_LINKS[g.kind];
            return (
              <div key={g.kind} className={cn("rounded-xl border bg-card p-4", needsDecision(g.kind) ? "border-border" : "border-dashed border-border")}>
                <div className="flex items-center justify-between gap-3">
                  <h3 className="flex items-center gap-2 text-sm font-semibold">
                    <Icon className={cn("h-4 w-4", g.kind === "payment_failed" || g.kind === "distribution_concern" ? "text-destructive" : "text-primary")} />
                    {t(`uiAdminPending.kind.${g.kind}`)}
                    <span className="text-xs font-normal tabular-nums text-muted-foreground">{g.total}</span>
                  </h3>
                  {more && <Link to={more} className="text-xs text-muted-foreground hover:text-primary">{t("uiAdminPending.seeAll")}</Link>}
                </div>
                <ul className="mt-1 divide-y divide-border">
                  {g.items.map((item) => <ItemRow key={item.item_id} kind={g.kind} item={item} />)}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
