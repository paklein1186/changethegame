import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Activity, Compass, MessageSquare, UserPlus } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { postExcerpt, type GuildActivity } from "@/lib/homeActivity";

const DAYS = 14;

/**
 * « Ce qui bouge dans mes guildes » : par guilde dont la personne est membre ou qu'elle suit, ce qui s'est passé
 * ces 14 derniers jours (publications des autres, nouveaux membres, nouvelles quêtes). Une ligne par guilde, pas
 * par événement ; caché tant qu'aucune de ses guildes n'a bougé.
 */
export function MyGuildsActivity({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const { data = [] } = useQuery({
    queryKey: ["my-guilds-activity", userId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("my_guilds_activity", { p_days: DAYS });
      if (error) throw error;
      return (data ?? []) as GuildActivity[];
    },
    staleTime: 60_000,
  });
  if (!data.length) return null;

  return (
    <section aria-labelledby="my-guilds-activity-title">
      <h2 id="my-guilds-activity-title" className="mb-1 flex items-center gap-2 text-base font-semibold text-foreground">
        <Activity className="h-4 w-4 text-primary" />{t("homeGuilds.title")}
      </h2>
      <p className="mb-3 text-xs text-muted-foreground">{t("homeGuilds.subtitle", { count: DAYS })}</p>
      <ul className="divide-y divide-border rounded-xl border border-border bg-card">
        {data.map((g) => (
          <li key={g.guild_id}>
            <Link to={`/guilds/${g.guild_id}`} className="flex items-start gap-3 p-3 transition-colors hover:bg-accent/30">
              <Avatar className="mt-0.5 h-11 w-11 shrink-0 rounded-lg bg-muted">
                {g.logo_url && <AvatarImage src={g.logo_url} alt="" />}
                <AvatarFallback className="rounded-lg text-xs">{g.name.slice(0, 1)}</AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-sm font-medium text-foreground">{g.name}</span>
                  {g.last_activity_at && (
                    <span className="shrink-0 text-[11px] text-muted-foreground">{formatDistanceToNow(new Date(g.last_activity_at), { addSuffix: true })}</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                  {g.posts > 0 && <span className="inline-flex items-center gap-1"><MessageSquare className="h-3 w-3" />{t("homeGuilds.posts", { count: g.posts })}</span>}
                  {g.new_members > 0 && <span className="inline-flex items-center gap-1"><UserPlus className="h-3 w-3" />{t("homeGuilds.newMembers", { count: g.new_members })}</span>}
                  {g.new_quests > 0 && <span className="inline-flex items-center gap-1"><Compass className="h-3 w-3" />{t("homeGuilds.newQuests", { count: g.new_quests })}</span>}
                </div>
                {g.last_post ? (
                  <p className="line-clamp-1 text-xs text-foreground/80">« {postExcerpt(g.last_post)} »</p>
                ) : g.last_quest_title ? (
                  <p className="line-clamp-1 text-xs text-foreground/80">{t("homeGuilds.latestQuest", { title: g.last_quest_title })}</p>
                ) : null}
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
