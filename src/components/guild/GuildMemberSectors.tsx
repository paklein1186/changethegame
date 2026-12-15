import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { translateTopicName } from "@/lib/entityLabels";
import { useTopics } from "@/hooks/useSupabaseData";

/**
 * Ce dont le réseau est capable (PA, 2026-12-14 : « guilde en chiffres ») : les secteurs où ses membres ont des
 * compétences confirmées, en nombre de personnes, sans noms. Rien pour une guilde sur invitation vue de dehors.
 * Les six plus représentés seulement (PA, 2026-12-14 : la liste entière, à une personne chacun, n'apprenait rien),
 * et seulement à partir de deux personnes (PA, 2026-12-15) : sans secteur partagé, le bloc n'apparaît pas.
 */
export const GUILD_SECTORS_SHOWN = 6;
export const GUILD_SECTOR_MIN_PEOPLE = 2;

export function GuildMemberSectors({ guildId }: { guildId: string }) {
  const { t } = useTranslation();
  const { data = [] } = useQuery({
    queryKey: ["guild-member-sectors", guildId],
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("guild_member_sectors", { p_guild_id: guildId });
      // Base pas encore migrée : pas de bloc.
      if (error) return [] as { topic_id: string; people: number }[];
      return (data ?? []) as { topic_id: string; people: number }[];
    },
    staleTime: 5 * 60_000,
  });
  const { data: topics } = useTopics();
  if (!data.length) return null;
  const name = (id: string) => {
    const topic = (topics ?? []).find((x: any) => x.id === id);
    return topic ? translateTopicName(topic.name, t) : null;
  };
  // La base les rend du plus au moins représenté ; secteurs inconnus écartés avant de couper.
  const shown = data.filter((s) => s.people >= GUILD_SECTOR_MIN_PEOPLE && name(s.topic_id)).slice(0, GUILD_SECTORS_SHOWN);
  if (!shown.length) return null;

  return (
    <section aria-labelledby={`guild-sectors-${guildId}`}>
      <h3 id={`guild-sectors-${guildId}`} className="mb-1 font-display font-semibold">{t("guildMemberSectors.title")}</h3>
      <p className="mb-3 text-xs text-muted-foreground">{t("guildMemberSectors.hint")}</p>
      <ul className="flex flex-wrap gap-2">
        {shown.map((s) => {
          const label = name(s.topic_id);
          return (
            <li key={s.topic_id} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs">
              <span className="font-medium text-foreground">{label}</span>
              <span className="inline-flex items-center gap-0.5 tabular-nums text-muted-foreground">
                <Users className="h-3 w-3" aria-hidden />{t("guildMemberSectors.people", { count: s.people })}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
