import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";
import { useTranslation } from "react-i18next";
import { ChevronRight, ListTodo } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { HintTooltip, HINTS } from "@/components/onboarding/ContextualHint";

type NextTask = { key: string; title: string; status: string; priority: string; due: string | null; href: string; context: string | null; image: string | null };

const PRIO: Record<string, number> = { HIGH: 0, MEDIUM: 1, NONE: 2, LOW: 3 };
const OPEN = ["BACKLOG", "TODO", "IN_PROGRESS"];

/** En cours d'abord, puis l'échéance la plus proche, puis la priorité. */
export function sortNextTasks<T extends { status: string; priority: string; due: string | null }>(tasks: T[]): T[] {
  return [...tasks].sort((a, b) =>
    Number(b.status === "IN_PROGRESS") - Number(a.status === "IN_PROGRESS")
    || (a.due ?? "9999").localeCompare(b.due ?? "9999")
    || (PRIO[a.priority] ?? 2) - (PRIO[b.priority] ?? 2));
}

/**
 * Les 5 prochaines tâches sur l'accueil (audit UX du 28/12, décision de PA) : le tableau complet doublait Mon espace et
 * poussait le reste vers le bas. Chaque tâche de quête montre l'image de sa guilde.
 */
export function HomeNextTasks({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const { data: tasks = [], isPending, isError } = useQuery({
    queryKey: ["home-next-tasks", userId],
    staleTime: 60_000,
    queryFn: async () => {
      const [personal, subtasks] = await Promise.all([
        supabase.from("personal_tasks" as any).select("id, title, status, priority, due_date, converted_to_quest_id, converted_to_subtask_id")
          .eq("user_id", userId).in("status", OPEN).limit(30),
        supabase.from("quest_subtasks" as any).select("id, title, status, priority, due_date, quest_id")
          .contains("assignee_user_ids", [userId]).in("status", OPEN).limit(30),
      ]);
      // Une liste qui n'a pas pu se charger n'est pas une liste vide : on ne dit pas « Rien à faire ».
      if (personal.error) throw personal.error;
      if (subtasks.error) throw subtasks.error;
      const subs = (subtasks.data ?? []) as any[];
      const questIds = [...new Set(subs.map((s) => s.quest_id))];
      const { data: quests } = questIds.length
        ? await supabase.from("quests").select("id, title, guilds(logo_url)").in("id", questIds)
        : { data: [] as any[] };
      const byQuest = new Map((quests ?? []).map((q: any) => [q.id, q]));
      const rows: NextTask[] = [
        ...((personal.data ?? []) as any[]).filter((p) => !p.converted_to_quest_id && !p.converted_to_subtask_id).map((p) => ({
          key: `p:${p.id}`, title: p.title, status: p.status, priority: p.priority, due: p.due_date, href: "/work?tab=tasks", context: null as string | null, image: null as string | null,
        })),
        ...subs.map((s) => ({
          key: `s:${s.id}`, title: s.title, status: s.status, priority: s.priority, due: s.due_date, href: `/quests/${s.quest_id}?tab=work`,
          context: byQuest.get(s.quest_id)?.title ?? null, image: byQuest.get(s.quest_id)?.guilds?.logo_url ?? null,
        })),
      ];
      return sortNextTasks(rows).slice(0, 5);
    },
  });

  return (
    <section aria-labelledby="home-next-tasks" className="space-y-3">
      <div className="flex items-center gap-2">
        <h2 id="home-next-tasks" className="text-base font-semibold text-foreground">{t("homeNextTasks.title")}</h2>
        <HintTooltip {...HINTS.tooltips.taskBoard} />
        <Link to="/work?tab=tasks" className="ml-auto inline-flex items-center gap-0.5 text-sm text-primary hover:underline">
          {t("homeNextTasks.all")}<ChevronRight className="h-3.5 w-3.5" />
        </Link>
      </div>
      {isPending ? (
        <div className="space-y-2" aria-busy="true" aria-label={t("homeNextTasks.loading")}>
          {Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-11 rounded-xl" />)}
        </div>
      ) : isError ? (
        <p className="text-sm text-muted-foreground">{t("homeNextTasks.error")}</p>
      ) : tasks.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("homeNextTasks.none")}</p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {tasks.map((task) => (
            <li key={task.key}>
              <Link to={task.href} className="flex items-center gap-3 px-3 py-2.5 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
                {task.image
                  ? <img src={task.image} alt="" className="h-8 w-8 shrink-0 rounded-lg object-cover bg-muted" loading="lazy" />
                  : <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><ListTodo className="h-4 w-4" /></span>}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{task.title}</span>
                  {task.context && <span className="block truncate text-xs text-muted-foreground">{task.context}</span>}
                </span>
                {task.status === "IN_PROGRESS" && <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">{t("homeNextTasks.inProgress")}</span>}
                {task.due && <span className="shrink-0 text-xs text-muted-foreground">{new Date(task.due).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
