import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ArrowRight, Boxes } from "lucide-react";
import { useDataClient } from "@/components/viewAs/ViewAsContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { guildResources, liveQuests } from "@/lib/guildQuestResources";
import type { QuestResource } from "@/lib/questResources";

const INITIAL = 6;

/** Onglet Travail d'une guilde : les ressources de ses quêtes, à côté de leurs besoins. */
export function GuildQuestResources({ guildId, quests }: { guildId: string; quests: { id: string; title: string; status?: string | null }[] }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const live = useMemo(() => liveQuests(quests), [quests]);
  const questIds = useMemo(() => live.map((q) => q.id).sort(), [live]);
  // Lu avec le client de la page : sans session en aperçu public (src/lib/viewAs.ts).
  const { client, key } = useDataClient();

  const { data: rows = [] } = useQuery({
    queryKey: key(["guild-quest-resources", guildId, questIds]),
    enabled: questIds.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await (client as any).from("quest_resources")
        .select("id, quest_id, kind, title, description, offered_by, capability_id, source, created_at")
        .in("quest_id", questIds).order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      return (data ?? []) as QuestResource[];
    },
  });
  const resources = useMemo(() => guildResources(rows, live), [rows, live]);

  const offererIds = useMemo(() => [...new Set(resources.map((r) => r.offered_by).filter((id): id is string => !!id))].sort(), [resources]);
  const { data: people = [] } = useQuery({
    queryKey: key(["quest-resources-people", offererIds]),
    enabled: offererIds.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await client.from("profiles").select("user_id, name").in("user_id", offererIds);
      return (data ?? []) as { user_id: string; name: string | null }[];
    },
  });

  if (resources.length === 0) return null;
  const shown = expanded ? resources : resources.slice(0, INITIAL);
  const nameOf = (id: string) => people.find((p) => p.user_id === id)?.name ?? t("questResources.someone");

  return (
    <section>
      <div className="mb-3">
        <h3 className="font-display font-semibold flex items-center gap-2">
          <Boxes className="h-4 w-4 text-primary" /> {t("guildQuestResources.title", { count: resources.length })}
        </h3>
        <p className="text-xs text-muted-foreground mt-0.5">{t("guildQuestResources.subtitle")}</p>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {shown.map((r) => (
          <li key={r.id} className="rounded-lg border border-border bg-card p-4 flex flex-col gap-2">
            <div className="flex items-start justify-between gap-2">
              <p className="font-medium text-sm">{r.title}</p>
              <Badge variant="outline" className="text-[10px] shrink-0">{t(`questResources.kinds.${r.kind}`)}</Badge>
            </div>
            {r.description && <p className="text-xs text-muted-foreground line-clamp-2">{r.description}</p>}
            <p className="text-[11px] text-muted-foreground">
              {r.offered_by
                ? <>{t("questResources.by")} <Link to={`/users/${r.offered_by}`} className="font-medium text-foreground hover:underline">{nameOf(r.offered_by)}</Link></>
                : t("guildQuestResources.ofProject")}
            </p>
            <Link to={`/quests/${r.quest_id}?tab=resources`} className="text-xs text-primary hover:underline inline-flex items-center gap-1 w-fit mt-auto">
              {t("guildQuestNeeds.forQuest", { quest: r.questTitle })} <ArrowRight className="h-3 w-3" />
            </Link>
          </li>
        ))}
      </ul>
      {resources.length > INITIAL && (
        <Button variant="link" size="sm" className="mt-2 px-0" onClick={() => setExpanded((v) => !v)}>
          {expanded ? t("guildQuestNeeds.showLess") : t("guildQuestResources.showAll", { count: resources.length })}
        </Button>
      )}
    </section>
  );
}
