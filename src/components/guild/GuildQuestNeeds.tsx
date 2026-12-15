import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { HandHeart, ArrowRight, CalendarCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useDataClient } from "@/components/viewAs/ViewAsContext";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { groupGuildNeeds, type NeedMatch, type QuestNeedRow } from "@/lib/guildQuestNeeds";

const INITIAL = 6;
const helperUrl = (m: NeedMatch) =>
  m.helper_type === "profile" ? `/users/${m.helper_id}` : m.helper_type === "guild" ? `/guilds/${m.helper_id}` : `/companies/${m.helper_id}`;

/** Work tab of a guild: what its quests need, and who in the network has the skills for it. */
export function GuildQuestNeeds({ guildId, quests }: { guildId: string; quests: { id: string; title: string; status?: string | null }[] }) {
  const { t } = useTranslation();
  const currentUser = useCurrentUser();
  const [expanded, setExpanded] = useState(false);
  const live = useMemo(() => quests.filter((q) => !["COMPLETED", "CANCELLED", "DRAFT"].includes(String(q.status ?? "").toUpperCase())), [quests]);
  const questIds = useMemo(() => live.map((q) => q.id).sort(), [live]);
  // Lu avec le client de la page : sans session en aperçu public (src/lib/viewAs.ts).
  const { client, key } = useDataClient();

  const { data: needs = [] } = useQuery({
    queryKey: key(["guild-quest-needs", guildId, questIds]),
    enabled: questIds.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await client.from("quest_needs")
        .select("id, quest_id, title, description, category, status, created_at")
        .in("quest_id", questIds);
      if (error) throw error;
      return (data ?? []) as QuestNeedRow[];
    },
  });

  // Same query as the guild's opportunities panel: shared cache, one call.
  const { data: matches = [] } = useQuery({
    queryKey: ["opportunities", currentUser.id ?? null, guildId, "me"],
    enabled: !!currentUser.id && questIds.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("get_opportunities", { p_scope: "me", p_guild_id: guildId, p_limit: 120 });
      if (error) throw error;
      return (data ?? []) as NeedMatch[];
    },
  });

  const grouped = useMemo(() => groupGuildNeeds(needs, matches, live), [needs, matches, live]);
  if (grouped.length === 0) return null;
  const shown = expanded ? grouped : grouped.slice(0, INITIAL);

  return (
    <section>
      <div className="mb-3">
        <h3 className="font-display font-semibold flex items-center gap-2">
          <HandHeart className="h-4 w-4 text-primary" /> {t("guildQuestNeeds.title", { count: grouped.length })}
        </h3>
        <p className="text-xs text-muted-foreground mt-0.5">{t("guildQuestNeeds.subtitle")}</p>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {shown.map((n) => (
          <li key={n.key} className="rounded-lg border border-border bg-card p-4 flex flex-col gap-2">
            <div className="flex items-start justify-between gap-2">
              <p className="font-medium text-sm">{n.title}</p>
              <div className="flex gap-1 shrink-0">
                {n.kind === "implied" && <Badge variant="secondary" className="text-[10px]" title={t("matchOpportunities.impliedHint")}>{t("matchOpportunities.implied")}</Badge>}
                <Badge variant="outline" className="text-[10px]">{t(`matchOpportunities.category.${n.category}`, n.category)}</Badge>
              </div>
            </div>
            {n.description && <p className="text-xs text-muted-foreground line-clamp-2">{n.description}</p>}
            <Link to={`/quests/${n.questId}`} className="text-xs text-primary hover:underline inline-flex items-center gap-1 w-fit">
              {t("guildQuestNeeds.forQuest", { quest: n.questTitle })} <ArrowRight className="h-3 w-3" />
            </Link>
            <div className="border-t border-border pt-2 mt-auto">
              {n.helpers.length > 0 ? (
                <>
                  <p className="text-[11px] font-medium text-muted-foreground mb-1.5">{t("guildQuestNeeds.couldHelp")}</p>
                  <ul className="space-y-1.5">
                    {n.helpers.map((m) => (
                      <li key={`${m.helper_type}:${m.helper_id}`} className="flex items-center gap-2 text-xs">
                        <Avatar className="h-6 w-6">
                          <AvatarImage src={m.helper_avatar ?? undefined} />
                          <AvatarFallback className="text-[10px]">{(m.helper_name ?? "?").slice(0, 1)}</AvatarFallback>
                        </Avatar>
                        <Link to={helperUrl(m)} className="font-medium hover:underline truncate">{m.helper_name ?? t("guildQuestNeeds.someone")}</Link>
                        <span className="text-muted-foreground truncate" title={m.capability_label}>· {m.capability_label}</span>
                        {m.capability_service_url && (
                          <Button asChild size="sm" variant="outline" className="h-6 px-2 text-[11px] ml-auto shrink-0 gap-1">
                            <Link to={m.capability_service_url}><CalendarCheck className="h-3 w-3" /> {t("guildQuestNeeds.book")}</Link>
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="text-[11px] text-muted-foreground">
                  {currentUser.id ? t("guildQuestNeeds.noMatch") : t("guildQuestNeeds.signInForMatches")}
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
      {grouped.length > INITIAL && (
        <Button variant="link" size="sm" className="mt-2 px-0" onClick={() => setExpanded((v) => !v)}>
          {expanded ? t("guildQuestNeeds.showLess") : t("guildQuestNeeds.showAll", { count: grouped.length })}
        </Button>
      )}
    </section>
  );
}
