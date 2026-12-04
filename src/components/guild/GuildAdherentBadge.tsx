import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";

/**
 * Identifiants des personnes dont l'adhésion est en cours, pour une guilde (requête partagée). Les lignes d'adhésion
 * des autres (montants, Stripe) ne sont plus lisibles : guild_adherent_ids ne renvoie que les identifiants.
 */
export function useGuildAdherents(guildId: string) {
  return useQuery({
    queryKey: ["guild-adherents", guildId],
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("guild_adherent_ids", { p_guild_id: guildId });
      if (error) throw error;
      return new Set(((data as string[] | null) ?? []).map(String));
    },
    staleTime: 60_000,
  });
}

/** « Adhérent » si la cotisation est à jour ; sinon « Observateur » quand la guilde propose une adhésion. */
export function GuildAdherentBadge({ guild, userId }: { guild: any; userId: string }) {
  const { t } = useTranslation();
  const offers = Boolean(guild?.euro_membership_enabled || guild?.enable_membership);
  const { data: adherents } = useGuildAdherents(guild.id);
  if (!offers || !adherents) return null;
  return adherents.has(userId) || guild.created_by_user_id === userId ? (
    <Badge className="text-[10px] px-1.5 py-0">{t("uiGuildAdherentBadge.adherent")}</Badge>
  ) : (
    <Badge variant="outline" className="text-[10px] px-1.5 py-0">{t("uiGuildAdherentBadge.observateur")}</Badge>
  );
}
