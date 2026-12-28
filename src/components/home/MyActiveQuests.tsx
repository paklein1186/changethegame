import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { CalendarClock, Compass, HandHelping, ListTodo, Megaphone } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { enUS, fr } from "date-fns/locale";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import questPattern from "@/assets/patterns/quest-pattern.jpg";
import { DEFAULT_QUEST_SORT, isOverdue, isQuestSort, questLevelKey, QUEST_SORTS, sortActiveQuests, type ActiveQuest, type QuestSort } from "@/lib/homeActivity";

const SHOWN = 4;

function QuestCard({ q, sort, image }: { q: ActiveQuest; sort: QuestSort; image?: string | null }) {
  const { t, i18n } = useTranslation();
  const ago = (d: string) => formatDistanceToNow(new Date(d), { addSuffix: true, locale: i18n.language.startsWith("fr") ? fr : enUS });
  // Ce qui justifie la place de la carte dans le tri choisi (le nombre de tâches se lit déjà sur la carte).
  const reason = sort === "viewed" && q.last_viewed_at ? t("homeQuests.viewedAgo", { ago: ago(q.last_viewed_at) })
    : sort === "active" ? t("homeQuests.activity", { count: q.activity_30d ?? 0 })
    : sort === "recent" && q.quest_created_at ? t("homeQuests.createdAgo", { ago: ago(q.quest_created_at) })
    : null;
  const day = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString(i18n.language, { day: "numeric", month: "short" });
  const overdue = isOverdue(q.next_task_due);
  return (
    <li className="min-w-0">
      <Link to={`/quests/${q.quest_id}`} className="block h-full rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/50 hover:bg-accent/30">
        <div className="flex items-start justify-between gap-3">
          {/* L'image de la quête, ou le logo de sa guilde (PA, 28/12 : un accueil plus visuel). */}
          <img src={image || questPattern} alt="" loading="lazy" className="h-12 w-12 shrink-0 rounded-lg bg-muted object-cover" />
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-sm font-semibold text-foreground">{q.title}</h3>
            {(q.guild_name || reason) && (
              <p className="truncate text-xs text-muted-foreground">{[q.guild_name, reason].filter(Boolean).join(" · ")}</p>
            )}
          </div>
          <Badge variant="secondary" className="shrink-0 text-[11px]">{t(`homeQuests.level.${questLevelKey(q.my_level)}`)}</Badge>
        </div>
        <ul className="mt-3 space-y-1.5 text-xs">
          {q.next_task_title ? (
            <li className="flex items-center gap-1.5 text-foreground">
              <ListTodo className="h-3.5 w-3.5 shrink-0 text-primary" />
              <span className="min-w-0 truncate">{q.next_task_title}</span>
              {q.next_task_due && (
                <span className={cn("ml-auto shrink-0 tabular-nums", overdue ? "text-destructive" : "text-muted-foreground")}>
                  {overdue ? t("homeQuests.overdue", { date: day(q.next_task_due) }) : day(q.next_task_due)}
                </span>
              )}
              {q.my_open_tasks > 1 && <span className="shrink-0 text-muted-foreground">+{q.my_open_tasks - 1}</span>}
            </li>
          ) : null}
          {q.open_needs > 0 && (
            <li className="flex items-center gap-1.5 text-muted-foreground">
              <HandHelping className="h-3.5 w-3.5 shrink-0" />{t("homeQuests.openNeeds", { count: q.open_needs })}
            </li>
          )}
          {q.last_update_title ? (
            <li className="flex items-center gap-1.5 text-muted-foreground">
              <Megaphone className="h-3.5 w-3.5 shrink-0" />
              <span className="min-w-0 truncate">{q.last_update_title}</span>
              {q.last_update_at && <span className="ml-auto shrink-0">{ago(q.last_update_at)}</span>}
            </li>
          ) : !q.next_task_title && q.open_needs === 0 ? (
            <li className="flex items-center gap-1.5 text-muted-foreground"><CalendarClock className="h-3.5 w-3.5 shrink-0" />{t("homeQuests.quiet")}</li>
          ) : null}
        </ul>
      </Link>
    </li>
  );
}

/**
 * « Mes quêtes en cours » : les quêtes où la personne est responsable, équipe ou contributrice, avec sa prochaine
 * tâche, les besoins ouverts et la dernière nouvelle, triées au choix (plus de tâches à faire par défaut). Toujours
 * affiché : sans quête, une invitation à en trouver une.
 */
export function MyActiveQuests({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const sortKey = `home-quests-sort-${userId}`;
  const [sort, setSortRaw] = useState<QuestSort>(() => {
    try { const v = localStorage.getItem(sortKey); if (isQuestSort(v)) return v; } catch { /* stockage indisponible */ }
    return DEFAULT_QUEST_SORT;
  });
  const setSort = (v: string) => {
    if (!isQuestSort(v)) return;
    setSortRaw(v);
    try { localStorage.setItem(sortKey, v); } catch { /* stockage indisponible */ }
  };
  const { data = [], isLoading, isError } = useQuery({
    queryKey: ["my-active-quests", userId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("my_active_quests");
      if (error) throw error;
      return (data ?? []) as ActiveQuest[];
    },
    staleTime: 60_000,
  });
  const sorted = useMemo(() => sortActiveQuests(data, sort), [data, sort]);
  const questIds = useMemo(() => data.map((q) => q.quest_id), [data]);
  const { data: images = {} } = useQuery({
    queryKey: ["my-active-quests-images", questIds],
    enabled: questIds.length > 0,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data: rows } = await supabase.from("quests").select("id, cover_image_url, guilds(logo_url)").in("id", questIds);
      return Object.fromEntries(((rows ?? []) as any[]).map((r) => [r.id, r.cover_image_url ?? r.guilds?.logo_url ?? null])) as Record<string, string | null>;
    },
  });
  const shown = all ? sorted : sorted.slice(0, SHOWN);
  // Sans réponse de la base, rien plutôt qu'un « aucune quête » faux.
  if (isError) return null;

  return (
    <section aria-labelledby="my-active-quests-title">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="my-active-quests-title" className="flex items-center gap-2 text-base font-semibold text-foreground">
          <Compass className="h-4 w-4 text-primary" />{t("homeQuests.title")}
        </h2>
        {data.length > 0 && (
          <div className="flex items-center gap-3">
            {data.length > 1 && (
              <Select value={sort} onValueChange={setSort}>
                <SelectTrigger className="h-8 w-auto gap-1 border-none bg-transparent px-2 text-xs text-muted-foreground shadow-none hover:text-foreground" aria-label={t("homeQuests.sortLabel")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent align="end">
                  {QUEST_SORTS.map((k) => <SelectItem key={k} value={k} className="text-xs">{t(`homeQuests.sort.${k}`)}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
            <Link to="/work?tab=quests" className="text-xs text-muted-foreground hover:text-primary">{t("homeQuests.seeAll")}</Link>
          </div>
        )}
      </div>
      {isLoading ? (
        <div className="h-24 animate-pulse rounded-xl bg-muted/50" />
      ) : data.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
          {t("homeQuests.empty")}{" "}
          <Link to="/explore?tab=quests" className="font-medium text-primary hover:underline">{t("homeQuests.emptyAction")}</Link>
        </div>
      ) : (
        <>
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">{shown.map((q) => <QuestCard key={q.quest_id} q={q} sort={sort} image={images[q.quest_id]} />)}</ul>
          {data.length > SHOWN && (
            <Button variant="ghost" size="sm" className="mt-2" onClick={() => setAll((v) => !v)}>
              {all ? t("homeQuests.showLess") : t("homeQuests.showAll", { count: data.length })}
            </Button>
          )}
        </>
      )}
    </section>
  );
}
