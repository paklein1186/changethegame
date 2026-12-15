import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { enUS, fr } from "date-fns/locale";
import { AlertTriangle, Landmark, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { escrowTotals, normalizeEscrowRow } from "@/lib/questEscrowAdmin";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

/** admin_quest_credit_escrows n'est pas encore dans les types générés. */
type Rpc = { rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message?: string } | null }> };
const db = supabase as unknown as Rpc;

/**
 * Admin › Paiements › Séquestres (lecture seule) : les séquestres en crédits des quêtes, avec la part adossée à des
 * débits inscrits et la part qui ne l'est pas (remplie avant le 2026-12-15 sans débit). Décision de PA du 2026-12-15 :
 * ces séquestres restent, ne paient que le travail de la quête et ne se remboursent pas. Rien ne s'écrit d'ici.
 */
export default function AdminQuestCreditEscrows() {
  const { t, i18n } = useTranslation();
  const locale = i18n.language.startsWith("fr") ? fr : enUS;
  const { data: rows = [], isLoading, isError } = useQuery({
    queryKey: ["admin-quest-credit-escrows"],
    queryFn: async () => {
      const { data, error } = await db.rpc("admin_quest_credit_escrows");
      if (error) throw error;
      return ((data ?? []) as Record<string, unknown>[]).map(normalizeEscrowRow);
    },
    staleTime: 60_000,
  });
  const totals = escrowTotals(rows);
  const n = (v: number) => new Intl.NumberFormat(i18n.language).format(v);
  const date = (iso: string | null) => (iso ? format(new Date(iso), "d MMM yyyy", { locale }) : "—");

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h2 className="flex items-center gap-2 font-display text-2xl font-bold">
          <Landmark className="h-6 w-6 text-primary" /> {t("uiAdminEscrows.title")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("uiAdminEscrows.intro")}</p>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : isError ? (
        <p className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          <AlertTriangle className="h-4 w-4 shrink-0" />{t("uiAdminEscrows.loadFailed")}
        </p>
      ) : rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">{t("uiAdminEscrows.none")}</p>
      ) : (
        <>
          <p className="text-sm tabular-nums">
            {t("uiAdminEscrows.totals", { count: totals.quests, escrow: n(totals.escrow), backed: n(totals.backed), unbacked: n(totals.unbacked) })}
          </p>
          <div className="overflow-x-auto rounded-xl border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("uiAdminEscrows.colQuest")}</TableHead>
                  <TableHead>{t("uiAdminEscrows.colStatus")}</TableHead>
                  <TableHead className="text-right">{t("uiAdminEscrows.colEscrow")}</TableHead>
                  <TableHead className="text-right">{t("uiAdminEscrows.colBacked")}</TableHead>
                  <TableHead className="text-right">{t("uiAdminEscrows.colUnbacked")}</TableHead>
                  <TableHead>{t("uiAdminEscrows.colRemainder")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.quest_id} data-testid={`escrow-${row.quest_id}`}>
                    <TableCell>
                      <Link to={`/quests/${row.quest_id}`} className="font-medium text-primary hover:underline">{row.title}</Link>
                      {row.is_deleted && <Badge variant="outline" className="ml-2 text-[10px]">{t("uiAdminEscrows.deleted")}</Badge>}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {t(`uiAdminEscrows.questStatus.${row.status}`, { defaultValue: row.status })}
                      {row.closed_at && ` · ${date(row.closed_at)}`}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{n(row.escrow_credits)}</TableCell>
                    <TableCell className="text-right tabular-nums">{n(row.backed)}</TableCell>
                    <TableCell className={`text-right tabular-nums ${row.unbacked > 0 ? "font-medium text-destructive" : ""}`}>{n(row.unbacked)}</TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {row.remainder_status
                        ? t(`uiAdminEscrows.remainder.${row.remainder_status}`, { date: date(row.remainder_deadline), defaultValue: row.remainder_status })
                        : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
}
