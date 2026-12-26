import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { Building2, Recycle, Users } from "lucide-react";
import { CurrencyIcon, getCurrencyConfig } from "@/components/CurrencyIcon";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";

interface EconomyStats {
  total_credits_in_circulation: number;
  treasury_balance: number;
  total_lifetime_faded: number;
  monthly_faded: number;
  monthly_minted: number;
  active_holders: number;
}

export function EconomyDashboard() {
  const { t } = useTranslation();
  const { data: stats, isLoading } = useQuery({
    queryKey: ["economy-stats"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("economy_stats" as any)
        .select("*")
        .single();
      if (error) throw error;
      return data as unknown as EconomyStats;
    },
    staleTime: 60_000,
  });

  const items = [
    { icon: getCurrencyConfig("credits").icon, label: t("uiEconomyDashboard.platformCreditsInCirculation"), value: stats?.total_credits_in_circulation ?? 0, color: getCurrencyConfig("credits").colorClass },
    { icon: Building2, label: t("uiEconomyDashboard.treasuryBalance"), value: stats?.treasury_balance ?? 0, color: "text-warning-foreground" },
    { icon: Recycle, label: t("uiEconomyDashboard.redistributedThisMonth"), value: stats?.monthly_faded ?? 0, color: "text-success-foreground" },
    { icon: getCurrencyConfig("xp").icon, label: t("uiEconomyDashboard.mintedThisMonth"), value: stats?.monthly_minted ?? 0, color: getCurrencyConfig("xp").colorClass },
    { icon: getCurrencyConfig("credits").icon, label: t("uiEconomyDashboard.totalLifetimeRedistributed"), value: stats?.total_lifetime_faded ?? 0, color: "text-orange-500" },
    { icon: Users, label: t("uiEconomyDashboard.activeHolders"), value: stats?.active_holders ?? 0, color: "text-violet-500" },
  ];

  if (isLoading) {
    return (
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-24 rounded-lg" />
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
      {items.map((item) => (
        <Card key={item.label} className="border-border/50 bg-muted/30">
          <CardContent className="p-4 flex flex-col items-center text-center gap-1">
            <item.icon className={`h-5 w-5 ${item.color}`} />
            <p className="text-xl font-bold">{item.value.toLocaleString()}</p>
            <p className="text-[11px] text-muted-foreground leading-tight">{item.label}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
