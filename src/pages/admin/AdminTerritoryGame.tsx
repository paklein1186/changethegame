import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Gamepad2 } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import {
  TERRITORY_GAME_PERIODS,
  shareOfVisits,
  summarizeTerritoryGameFunnel,
  territoryGameEventLabel,
  type TerritoryGameFunnelRow,
} from "@/lib/territoryGameAdmin";

/**
 * Mesures du jeu découverte (migration 20270119430000) : l'entonnoir vient de territorygame_funnel(p_days),
 * une seule lecture réservée aux administrateurs de la plateforme. Le jeu ne note que des noms d'étapes :
 * aucun nom, aucun cookie, aucune adresse n'arrive sur cet écran.
 */
export default function AdminTerritoryGame() {
  const { t } = useTranslation();
  const [days, setDays] = useState<number>(30);

  const { data, error, isFetching } = useQuery({
    queryKey: ["admin-territory-game-funnel", days],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("territorygame_funnel", { p_days: days });
      if (error) throw error;
      return (data ?? []) as TerritoryGameFunnelRow[];
    },
  });

  const rows = data ?? [];
  const summary = summarizeTerritoryGameFunnel(rows);
  const cards = [
    { key: "visits", value: summary.visits, base: null as number | null },
    { key: "started", value: summary.started, base: summary.visits as number | null },
    { key: "finished", value: summary.finished, base: summary.visits as number | null },
    { key: "members", value: summary.members, base: summary.visits as number | null },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-display text-2xl font-bold">
          <Gamepad2 className="h-6 w-6 text-primary" /> {t("uiAdminTerritoryGame.title")}
        </h2>
        <div className="flex gap-1" role="group" aria-label={t("uiAdminTerritoryGame.period")}>
          {TERRITORY_GAME_PERIODS.map((period) => (
            <Button
              key={period}
              size="sm"
              variant={days === period ? "default" : "outline"}
              aria-pressed={days === period}
              onClick={() => setDays(period)}
            >
              {t("uiAdminTerritoryGame.days", { n: period })}
            </Button>
          ))}
        </div>
      </div>

      <p className="text-sm text-muted-foreground">{t("uiAdminTerritoryGame.intro")}</p>

      {error ? (
        <p className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
          {t("uiAdminTerritoryGame.error")}
        </p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {cards.map((card) => (
              <Card key={card.key}>
                <CardContent className="p-4">
                  <p className="font-display text-2xl font-bold">{card.value}</p>
                  <p className="text-sm text-muted-foreground">{t(`uiAdminTerritoryGame.${card.key}`)}</p>
                  {card.base !== null && card.base > 0 && (
                    <p className="text-xs text-muted-foreground">{shareOfVisits(card.value, card.base)} %</p>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>

          {rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {isFetching ? t("uiAdminTerritoryGame.loading") : t("uiAdminTerritoryGame.noData")}
            </p>
          ) : (
            <div className="overflow-hidden rounded-xl border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("uiAdminTerritoryGame.step")}</TableHead>
                    <TableHead>{t("uiAdminTerritoryGame.detail")}</TableHead>
                    <TableHead className="text-right">{t("uiAdminTerritoryGame.sessions")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow key={`${row.event}-${row.detail ?? ""}`}>
                      <TableCell className="text-sm">{territoryGameEventLabel(row.event, t)}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{row.detail || "—"}</TableCell>
                      <TableCell className="text-right text-sm font-semibold">{row.sessions}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
