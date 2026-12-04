import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

export const GUILD_CAPABILITIES_ANCHOR = "guild-capabilities";
export const capabilitiesToConfirmKey = (guildId: string) => ["guild-capabilities-to-confirm", guildId];

/**
 * Capacités de la guilde encore à confirmer, avec le nombre d'opportunités que leur confirmation montrerait aux
 * visiteurs (besoins déclarés seulement : un besoin détecté reste réservé au porteur du projet). Admins seulement.
 */
export function useGuildCapabilitiesToConfirm(guildId: string, enabled: boolean) {
  return useQuery({
    queryKey: capabilitiesToConfirmKey(guildId),
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("guild_capabilities_to_confirm", { p_guild_id: guildId });
      if (error) throw error;
      return Object.fromEntries(((data ?? []) as { capability_id: string; opportunity_count: number }[]).map((r) => [r.capability_id, r.opportunity_count])) as Record<string, number>;
    },
  });
}

/** « 12 opportunités ne sont visibles que par vous » : mène aux capacités à confirmer, plus bas sur la page. */
export function HiddenOpportunitiesHint({ counts }: { counts: Record<string, number> | undefined }) {
  const { t } = useTranslation();
  const total = Object.values(counts ?? {}).reduce((a, b) => a + b, 0);
  if (!total) return null;
  const capabilities = Object.keys(counts ?? {}).length;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-dashed border-border bg-muted/30 px-4 py-3 text-sm">
      <EyeOff className="h-4 w-4 shrink-0 text-muted-foreground" />
      <p className="min-w-0 flex-1 text-muted-foreground">{t("guildCapabilitiesToConfirm.hint", { count: total, capabilities })}</p>
      <Button size="sm" variant="outline" onClick={() => document.getElementById(GUILD_CAPABILITIES_ANCHOR)?.scrollIntoView({ behavior: "smooth", block: "start" })}>
        {t("guildCapabilitiesToConfirm.action", { count: capabilities })}
      </Button>
    </div>
  );
}
