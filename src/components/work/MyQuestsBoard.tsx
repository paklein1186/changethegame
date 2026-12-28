import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { formatDistanceToNow } from "date-fns";
import { enUS, fr } from "date-fns/locale";
import { Building2, ChevronDown, HandHelping, ListTodo, MessageSquareReply, Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { questLevelKey, type ActiveQuest } from "@/lib/homeActivity";
import { groupQuests, isQuestView, isClosedQuest, QUEST_VIEWS, type QuestBoardItem, type QuestGroup, type QuestView } from "@/lib/questBoard";
import { QuestStarButton } from "@/components/QuestStarButton";
import { usePendingActions } from "@/hooks/usePendingActions";
import questPattern from "@/assets/patterns/quest-pattern.jpg";

const LEVELS = ["lead", "equipe", "contributeur", "suivi"];

/**
 * Mon espace › Quêtes (demande de PA, 28/12) : des lignes compactes avec l'image de la quête ou de sa guilde, ce qui
 * attend la personne (tâches, besoins supposés à valider, besoins ouverts) et la dernière modification, lues par
 * « À traiter », « Par structure » ou « Récentes » ; les terminées sont repliées.
 */
export function MyQuestsBoard({ userId, pinnedSet }: { userId: string; pinnedSet: Set<string> }) {
  const { t, i18n } = useTranslation();
  const viewKey = `work-quests-view-${userId}`;
  const [view, setViewRaw] = useState<QuestView>(() => {
    try { const v = localStorage.getItem(viewKey); if (isQuestView(v)) return v; } catch { /* stockage indisponible */ }
    return "todo";
  });
  const setView = (v: QuestView) => {
    setViewRaw(v);
    try { localStorage.setItem(viewKey, v); } catch { /* stockage indisponible */ }
  };

  // Même requête et même clé que l'accueil : une seule lecture pour les deux.
  const { data: active = [] } = useQuery({
    queryKey: ["my-active-quests", userId],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("my_active_quests");
      if (error) throw error;
      return (data ?? []) as ActiveQuest[];
    },
  });

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["work-quest-board", userId],
    staleTime: 60_000,
    queryFn: async () => {
      const select = "id, title, status, quest_nature, cover_image_url, company_id, updated_at, created_at, created_by_user_id, guild_id, is_deleted, guilds(id, name, logo_url)";
      const [parts, created, suggestions] = await Promise.all([
        supabase.from("quest_participants").select(`quest_id, role, status, access_level, quests(${select})`).eq("user_id", userId),
        supabase.from("quests").select(select).eq("created_by_user_id", userId),
        supabase.from("need_suggestions" as any).select("quest_id").eq("status", "suggested"),
      ]);
      const byId = new Map<string, { quest: any; role?: string; access?: string | null }>();
      for (const q of (created.data ?? []) as any[]) byId.set(q.id, { quest: q, role: "OWNER" });
      for (const p of (parts.data ?? []) as any[]) {
        if (!p.quests || byId.has(p.quest_id)) continue;
        if (["PENDING", "REJECTED", "DECLINED", "LEFT", "REMOVED", "CANCELLED"].includes(String(p.status ?? "").toUpperCase())) continue;
        byId.set(p.quest_id, { quest: p.quests, role: p.role, access: p.access_level });
      }
      const sugg = new Map<string, number>();
      for (const s of (suggestions.data ?? []) as any[]) sugg.set(s.quest_id, (sugg.get(s.quest_id) ?? 0) + 1);
      return [...byId.values()]
        .filter(({ quest }) => !quest.is_deleted && quest.quest_nature !== "IDEA")
        .map(({ quest, role, access }) => ({ quest, role, access, suggestions: sugg.get(quest.id) ?? 0 }));
    },
  });

  // Réponses à mes besoins qui attendent ma décision, par quête (même source que « À traiter » sur l'accueil).
  const { data: pendingActions } = usePendingActions(userId);
  const responsesByQuest = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of pendingActions ?? []) if (a.kind === "need_response" && a.context_id) m.set(a.context_id, (m.get(a.context_id) ?? 0) + a.total);
    return m;
  }, [pendingActions]);

  const items: QuestBoardItem[] = useMemo(() => {
    const live = new Map(active.map((a) => [a.quest_id, a]));
    return rows.map(({ quest, role, access, suggestions }) => {
      const a = live.get(quest.id);
      const level = a?.my_level
        ?? (quest.created_by_user_id === userId || ["ADMIN", "OWNER", "HOST", "CO_HOST"].includes(String(role ?? "").toUpperCase()) ? "lead" : access ?? "equipe");
      return {
        id: quest.id,
        title: quest.title,
        status: quest.status,
        image: quest.cover_image_url ?? quest.guilds?.logo_url ?? null,
        guildId: quest.guild_id ?? null,
        guildName: quest.guilds?.name ?? a?.guild_name ?? null,
        guildLogo: quest.guilds?.logo_url ?? null,
        level,
        myOpenTasks: a?.my_open_tasks ?? 0,
        openNeeds: a?.open_needs ?? 0,
        suggestions,
        responses: responsesByQuest.get(quest.id) ?? 0,
        lastActivity: [quest.updated_at, a?.last_activity_at, quest.created_at].filter(Boolean).sort().pop() ?? null,
        pinned: pinnedSet.has(quest.id),
        isClient: !!quest.company_id,
      };
    });
  }, [rows, active, pinnedSet, userId, responsesByQuest]);

  const groups = useMemo(() => groupQuests(items, view), [items, view]);
  const ago = (d: string) => formatDistanceToNow(new Date(d), { addSuffix: true, locale: i18n.language.startsWith("fr") ? fr : enUS });

  if (isLoading) return null;
  if (items.length === 0) return null;

  const groupTitle = (g: QuestGroup) =>
    g.key.startsWith("guild:") ? g.label : t(`questBoard.groups.${g.key}`);

  const row = (q: QuestBoardItem) => (
    <li key={q.id} className="relative">
      <Link to={`/quests/${q.id}`} className={cn("flex items-center gap-3 px-3 py-2.5 pr-12 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset", isClosedQuest(q) && "opacity-70")}>
        <img src={q.image || questPattern} alt="" loading="lazy" className="h-10 w-10 shrink-0 rounded-lg object-cover bg-muted" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-foreground">{q.title}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {[view !== "guild" ? q.guildName : null,
              LEVELS.includes(q.level) ? t(`questBoard.level.${q.level === "suivi" ? "suivi" : questLevelKey(q.level)}`) : null,
              q.lastActivity ? t("questBoard.changed", { ago: ago(q.lastActivity) }) : null].filter(Boolean).join(" · ")}
          </span>
        </span>
        <span className="hidden sm:flex shrink-0 items-center gap-1.5">
          {q.responses > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[11px] font-medium text-primary-foreground" title={t("questBoard.responses", { count: q.responses })}>
              <MessageSquareReply className="h-3 w-3" />{q.responses}<span className="sr-only">{t("questBoard.responses", { count: q.responses })}</span>
            </span>
          )}
          {q.suggestions > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary" title={t("questBoard.suggestions", { count: q.suggestions })}>
              <Sparkles className="h-3 w-3" />{q.suggestions}<span className="sr-only">{t("questBoard.suggestions", { count: q.suggestions })}</span>
            </span>
          )}
          {q.myOpenTasks > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-foreground" title={t("questBoard.tasks", { count: q.myOpenTasks })}>
              <ListTodo className="h-3 w-3" />{q.myOpenTasks}<span className="sr-only">{t("questBoard.tasks", { count: q.myOpenTasks })}</span>
            </span>
          )}
          {q.openNeeds > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground" title={t("homeQuests.openNeeds", { count: q.openNeeds })}>
              <HandHelping className="h-3 w-3" />{q.openNeeds}<span className="sr-only">{t("homeQuests.openNeeds", { count: q.openNeeds })}</span>
            </span>
          )}
          {q.isClient && <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-[11px] text-accent-foreground"><Building2 className="h-3 w-3" />{t("uiWorkHub.client")}</span>}
        </span>
      </Link>
      <div className="absolute right-2 top-1/2 -translate-y-1/2">
        <QuestStarButton questId={q.id} pinned={q.pinned} scope="user" userId={userId} invalidateKeys={[["user-pinned-quests", userId]]} />
      </div>
    </li>
  );

  return (
    <div className="space-y-5">
      <div role="group" aria-label={t("questBoard.viewLabel")} className="inline-flex rounded-lg border border-border bg-card p-0.5">
        {QUEST_VIEWS.map((v) => (
          <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}
            className={cn("rounded-md px-3 h-9 sm:h-8 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              view === v ? "bg-primary/10 text-primary font-semibold" : "text-muted-foreground hover:text-foreground")}>
            {t(`questBoard.views.${v}`)}
          </button>
        ))}
      </div>

      {groups.map((g) => {
        const header = (
          <span className="flex items-center gap-2">
            {g.key.startsWith("guild:") && (g.logo
              ? <img src={g.logo} alt="" className="h-6 w-6 rounded-md object-cover" loading="lazy" />
              : <span className="flex h-6 w-6 items-center justify-center rounded-md bg-primary/10 text-xs font-semibold text-primary">{(g.label ?? "?").charAt(0).toUpperCase()}</span>)}
            <span className="text-sm font-semibold text-foreground">{groupTitle(g)}</span>
            <span className="text-xs text-muted-foreground tabular-nums">{g.items.length}</span>
          </span>
        );
        const list = <ul className="divide-y divide-border rounded-xl border border-border bg-card">{g.items.map(row)}</ul>;
        if (g.collapsed) {
          return (
            <details key={g.key} className="group">
              <summary className="flex cursor-pointer list-none items-center gap-2 py-1 [&::-webkit-details-marker]:hidden">
                {header}<ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
              </summary>
              <div className="mt-2">{list}</div>
            </details>
          );
        }
        return (
          <section key={g.key} className="space-y-2">
            <h3>{header}</h3>
            {list}
          </section>
        );
      })}
    </div>
  );
}
