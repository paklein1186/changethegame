import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCheck, ChevronDown, ChevronUp, Loader2, MoreHorizontal, Plus, RefreshCw, X } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { enUS, fr } from "date-fns/locale";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { Checkbox } from "@/components/ui/checkbox";
import { useNeedTranslations } from "@/hooks/useNeedTranslations";
import { translated, translatedOrNull } from "@/lib/needText";
import { BulkBar, ReviewModeSwitch, ReviewProgress, useReviewMode } from "@/components/work/ReviewControls";
import questPattern from "@/assets/patterns/quest-pattern.jpg";
import {
  acceptNeedSuggestions, assumedGuildChips, markNeedAlreadyMet, ASSUMED_SORTS, filterAssumedGroups, groupAssumedNeeds, isAssumedSort, NO_GUILD,
  proposeMoreNeeds, stopNeedSuggestions, type AssumedNeed, type AssumedQuestMeta, type AssumedSort,
} from "@/lib/assumedNeeds";

const db = supabase as any;
const SHOWN = 5;
/** Quêtes affichées avant « Voir plus », et pastilles de guilde avant « +N ». */
const QUESTS_SHOWN = 10;
const CHIPS_SHOWN = 6;

/**
 * Mon espace › Mon assistant : tous les besoins supposés qui attendent l'avis de la personne, quête par quête
 * (PA, 2026-12-14). L'assistant les a détectés ; chacun s'ajoute ou s'écarte, ou toute une quête d'un coup.
 * Seulement les quêtes qu'elle mène (my_need_suggestions, PA 2026-12-18 : un admin plateforme en voyait ~800),
 * 5 au plus par quête, et après un besoin écarté : en proposer d'autres ou ne plus suggérer.
 * Affichage digeste (PA, 28/12 : 450 besoins dans 90 quêtes) : une pastille par guilde pour n'afficher qu'elle, un tri
 * (récents, quêtes actives, urgents), l'image de chaque quête et ses deux premiers besoins visibles sans l'ouvrir.
 */
export function AssumedNeedsReview({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [openQuest, setOpenQuest] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [guild, setGuild] = useState<string | null>(null);
  const [allChips, setAllChips] = useState(false);
  const [limit, setLimit] = useState(QUESTS_SHOWN);
  const sortKey = `assumed-needs-sort-${userId}`;
  const [sort, setSortRaw] = useState<AssumedSort>(() => {
    try { const v = localStorage.getItem(sortKey); if (isAssumedSort(v)) return v; } catch { /* stockage indisponible */ }
    return "recent";
  });
  const setSort = (v: AssumedSort) => {
    setSortRaw(v);
    setLimit(QUESTS_SHOWN);
    try { localStorage.setItem(sortKey, v); } catch { /* stockage indisponible */ }
  };
  const key = ["assumed-needs-review", userId];

  const { data } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data: rows } = await db.rpc("my_need_suggestions");
      const groups = groupAssumedNeeds((rows ?? []) as AssumedNeed[]);
      const ids = groups.map((g) => g.questId);
      const meta: Record<string, AssumedQuestMeta> = {};
      for (let i = 0; i < ids.length; i += 200) {
        const { data: qs } = await supabase.from("quests")
          .select("id, title, cover_image_url, updated_at, guild_id, guilds(name, logo_url)").in("id", ids.slice(i, i + 200));
        for (const q of (qs ?? []) as any[]) {
          meta[q.id] = { title: q.title, image: q.cover_image_url ?? q.guilds?.logo_url ?? null, guildId: q.guild_id ?? null,
            guildName: q.guilds?.name ?? null, guildLogo: q.guilds?.logo_url ?? null, updatedAt: q.updated_at ?? null };
        }
      }
      // Seules les quêtes que la personne voit encore.
      return { groups: groups.filter((g) => meta[g.questId]), meta };
    },
    staleTime: 60_000,
  });
  const { i18n } = useTranslation();
  const groups = useMemo(() => data?.groups ?? [], [data]);
  const meta = useMemo(() => data?.meta ?? {}, [data]);
  const chips = useMemo(() => assumedGuildChips(groups, meta), [groups, meta]);
  const visible = useMemo(() => filterAssumedGroups(groups, meta, { guild, sort }), [groups, meta, guild, sort]);
  // Un besoin à la fois (PA, 28/12), dans l'ordre et le filtre choisis ; ou la liste, avec sélection et actions groupées.
  const [mode, setMode] = useReviewMode(`assumed-review-mode-${userId}`);
  const flat = useMemo(() => visible.flatMap((g) => g.items), [visible]);
  // Libellé et raison dans la langue de l'interface (PA, 28/12) ; l'original sinon.
  const tr = useNeedTranslations("need_suggestions", flat.map((n) => n.id));
  const lbl = (n: AssumedNeed) => translated(n.label, tr[n.id]?.title, i18n.language);
  const rsn = (n: AssumedNeed) => translatedOrNull(n.reason, tr[n.id]?.text, i18n.language);
  const [step, setStep] = useState(0);
  const stepIndex = Math.min(Math.max(step, 0), Math.max(flat.length - 1, 0));
  const current = flat[stepIndex];
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const toggleSelected = (id: string, on: boolean) => setSelected((prev) => {
    const next = new Set(prev);
    if (on) next.add(id); else next.delete(id);
    return next;
  });
  if (!groups.length) return null;
  const total = groups.reduce((s, g) => s + g.items.length, 0);
  const ago = (d: string) => formatDistanceToNow(new Date(d), { addSuffix: true, locale: i18n.language.startsWith("fr") ? fr : enUS });
  const newestOf = (items: AssumedNeed[]) => items.map((n) => n.created_at ?? "").sort().pop() || null;
  const pickGuild = (id: string | null) => { setGuild(id); setLimit(QUESTS_SHOWN); setOpenQuest(null); };
  const chipClass = (on: boolean) => cn(
    "inline-flex h-9 sm:h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    on ? "border-primary bg-primary/10 font-semibold text-primary" : "border-border bg-card text-muted-foreground hover:text-foreground");

  const refresh = (questId: string) => {
    qc.invalidateQueries({ queryKey: key });
    qc.invalidateQueries({ queryKey: ["need-suggestions", questId] });
    qc.invalidateQueries({ queryKey: ["quest-needs", questId] });
    qc.invalidateQueries({ queryKey: ["pi-news"] });
    qc.invalidateQueries({ queryKey: ["need-suggestions-stopped", questId] });
  };
  const more = async (questId: string, dismissRest = false) => {
    setBusy(`more:${questId}`);
    try { toast.success(t("needSuggestions.detected", { count: await proposeMoreNeeds(db, questId, { dismissRest }) })); }
    catch { toast.error(t("needSuggestions.failed")); }
    setBusy(null);
    refresh(questId);
  };
  const stop = async (questId: string) => {
    try { await stopNeedSuggestions(db, questId, userId); toast.success(t("needSuggestions.stoppedDone")); }
    catch { toast.error(t("needSuggestions.failed")); }
    refresh(questId);
  };
  const accept = async (n: AssumedNeed) => {
    setBusy(n.id);
    const { error } = await db.rpc("accept_need_suggestion", { _suggestion_id: n.id });
    setBusy(null);
    if (error) toast.error(t("needSuggestions.failed")); else { toast.success(t("needSuggestions.added")); refresh(n.quest_id); }
  };
  const alreadyMet = async (n: AssumedNeed) => {
    setBusy(n.id);
    try { await markNeedAlreadyMet(db, n.id); toast.success(t("assumedNeedsReview.alreadyMetDone")); refresh(n.quest_id); }
    catch { toast.error(t("needSuggestions.failed")); }
    setBusy(null);
  };
  const acceptAll = async (g: { questId: string; items: AssumedNeed[] }) => {
    setBusy(g.questId);
    const { added, failed } = await acceptNeedSuggestions((id) => db.rpc("accept_need_suggestion", { _suggestion_id: id }), g.items.map((n) => n.id));
    setBusy(null);
    if (!failed) toast.success(t("needSuggestions.addedAll", { count: added }));
    else if (added) toast.warning(t("needSuggestions.addedPartly", { added, failed }));
    else toast.error(t("needSuggestions.failed"));
    refresh(g.questId);
  };
  const dismiss = async (ids: string[], questId: string) => {
    setBusy(ids.length > 1 ? questId : ids[0]);
    const { data: done, error } = await db.from("need_suggestions").update({ status: "dismissed" }).in("id", ids).select("id");
    setBusy(null);
    if (error || !done?.length) { toast.error(t("needSuggestions.failed")); return; }
    refresh(questId);
    if (ids.length === 1) toast(t("needSuggestions.moreQuestion"), {
      action: { label: t("needSuggestions.more"), onClick: () => void more(questId) },
      cancel: { label: t("needSuggestions.stop"), onClick: () => void stop(questId) },
      duration: 10000,
    });
  };

  const bulk = async (action: "add" | "met" | "dismiss") => {
    const chosen = flat.filter((n) => selected.has(n.id));
    setBulkBusy(true);
    let ok = 0;
    if (action === "dismiss") {
      const { data: done } = await db.from("need_suggestions").update({ status: "dismissed" }).in("id", chosen.map((n) => n.id)).select("id");
      ok = done?.length ?? 0;
    } else {
      for (const n of chosen) {
        try {
          if (action === "met") await markNeedAlreadyMet(db, n.id);
          else { const { error } = await db.rpc("accept_need_suggestion", { _suggestion_id: n.id }); if (error) throw error; }
          ok += 1;
        } catch { /* compté dans les échecs */ }
      }
    }
    setBulkBusy(false);
    setSelected(new Set());
    for (const q of new Set(chosen.map((n) => n.quest_id))) refresh(q);
    if (ok === chosen.length) toast.success(t("assumedNeedsReview.bulkDone", { count: ok }));
    else toast.error(t("assistantTab.review.partial", { ok, total: chosen.length }));
  };
  const cm = current ? meta[current.quest_id] : undefined;

  return (
    <section id="besoins" className="space-y-3 scroll-mt-24">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="font-display font-semibold">{t("assumedNeedsReview.title", { count: total })}</h3>
          <p className="text-sm text-muted-foreground">{t("assumedNeedsReview.intro", { count: groups.length })}</p>
        </div>
        {flat.length > 1 && <ReviewModeSwitch mode={mode} onChange={setMode} />}
        <div role="group" aria-label={t("assumedNeedsReview.sortLabel")} className="flex w-full rounded-lg border border-border bg-card p-0.5 sm:inline-flex sm:w-auto [&>button]:flex-1 sm:[&>button]:flex-none">
          {ASSUMED_SORTS.map((v) => (
            <button key={v} type="button" aria-pressed={sort === v} onClick={() => setSort(v)}
              className={cn("h-9 sm:h-8 rounded-md px-3 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                sort === v ? "bg-primary/10 font-semibold text-primary" : "text-muted-foreground hover:text-foreground")}>
              {t(`assumedNeedsReview.sort.${v}`)}
            </button>
          ))}
        </div>
      </div>

      {chips.length > 1 && (
        <div role="group" aria-label={t("assumedNeedsReview.guildFilter")} className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 scrollbar-none sm:flex-wrap sm:overflow-visible">
          <button type="button" aria-pressed={guild === null} onClick={() => pickGuild(null)} className={chipClass(guild === null)}>
            {t("assumedNeedsReview.allGuilds")}<span className="tabular-nums opacity-70">{groups.length}</span>
          </button>
          {(allChips ? chips : chips.slice(0, CHIPS_SHOWN)).map((c) => (
            <button key={c.id} type="button" aria-pressed={guild === c.id} onClick={() => pickGuild(guild === c.id ? null : c.id)} className={chipClass(guild === c.id)}>
              {c.id !== NO_GUILD && (c.logo
                ? <img src={c.logo} alt="" className="h-5 w-5 rounded-full object-cover" loading="lazy" />
                : <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/10 text-[10px] font-semibold text-primary">{(c.name ?? "?").charAt(0).toUpperCase()}</span>)}
              <span className="max-w-[12rem] truncate">{c.id === NO_GUILD ? t("assumedNeedsReview.noGuild") : c.name}</span>
              <span className="tabular-nums opacity-70">{c.quests}</span>
            </button>
          ))}
          {chips.length > CHIPS_SHOWN && (
            <button type="button" aria-expanded={allChips} onClick={() => setAllChips((v) => !v)} className={chipClass(false)}>
              {allChips ? t("assumedNeedsReview.less") : t("assumedNeedsReview.moreGuilds", { count: chips.length - CHIPS_SHOWN })}
            </button>
          )}
        </div>
      )}

      {mode === "steps" && current ? (
        <div className="space-y-3 rounded-2xl border border-border bg-card p-3 sm:p-4">
          <ReviewProgress index={stepIndex} total={flat.length} onPrev={() => setStep(stepIndex - 1)} onNext={() => setStep(stepIndex + 1)} />
          <Link to={`/quests/${current.quest_id}?tab=opportunities`} className="flex items-center gap-3 rounded-lg hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <img src={cm?.image || questPattern} alt="" loading="lazy" className="h-12 w-12 shrink-0 rounded-lg bg-muted object-cover" />
            <span className="min-w-0">
              <span className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{[t("assumedNeedsReview.forQuest"), cm?.guildName].filter(Boolean).join(" · ")}</span>
              <span className="block truncate font-medium">{cm?.title}</span>
            </span>
          </Link>
          <div className="rounded-xl border border-dashed border-border p-4 space-y-2">
            <div className="flex flex-wrap gap-1.5">
              <Badge variant="outline" className="text-[11px]">{t(`matchOpportunities.category.${current.category}`, current.category)}</Badge>
              {current.priority === 1 && <Badge className="text-[11px]">{t("needSuggestions.urgent")}</Badge>}
            </div>
            <p className="text-base font-medium">{lbl(current)}</p>
            {current.reason && <p className="text-sm text-muted-foreground">{rsn(current)}</p>}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
            <Button className="h-10 gap-1.5" disabled={busy === current.id} onClick={() => void accept(current)}><Plus className="h-4 w-4" />{t("needSuggestions.add")}</Button>
            <Button variant="outline" className="h-10 gap-1.5" disabled={busy === current.id} title={t("assumedNeedsReview.alreadyMetHint")} onClick={() => void alreadyMet(current)}>
              <CheckCheck className="h-4 w-4" />{t("assumedNeedsReview.alreadyMet")}
            </Button>
            <Button variant="ghost" className="h-10 gap-1.5" disabled={busy === current.id} onClick={() => void dismiss([current.id], current.quest_id)}>
              <X className="h-4 w-4" />{t("needSuggestions.dismiss")}
            </Button>
          </div>
        </div>
      ) : (
      <>
      <ul className="space-y-2">
        {visible.slice(0, limit).map((g) => {
          const m = meta[g.questId];
          const isOpen = openQuest === g.questId;
          const shown = expanded[g.questId] ? g.items : g.items.slice(0, SHOWN);
          const urgentCount = g.items.filter((n) => n.priority === 1).length;
          const latest = newestOf(g.items);
          return (
            <li key={g.questId} className="rounded-xl border border-border bg-card">
              <button type="button" aria-expanded={isOpen} onClick={() => setOpenQuest(isOpen ? null : g.questId)}
                className="flex w-full items-center gap-2.5 sm:gap-3 rounded-xl p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                <img src={m.image || questPattern} alt="" loading="lazy" className="h-11 w-11 shrink-0 rounded-lg object-cover bg-muted" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{t("assumedNeedsReview.forQuest")}</span>
                  <span className="block truncate text-sm font-medium">{m.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {[m.guildName, latest ? t("assumedNeedsReview.detectedAgo", { ago: ago(latest) }) : null].filter(Boolean).join(" · ")}
                  </span>
                  {!isOpen && (
                    <span className="mt-1.5 hidden sm:flex flex-wrap gap-1">
                      {g.items.slice(0, 2).map((n) => (
                        <span key={n.id} className="max-w-[16rem] truncate rounded-full bg-muted px-2 py-0.5 text-[11px] text-foreground">{lbl(n)}</span>
                      ))}
                      {g.items.length > 2 && <span className="px-1 text-[11px] text-muted-foreground">+{g.items.length - 2}</span>}
                    </span>
                  )}
                </span>
                {urgentCount > 0 && <Badge className="shrink-0 text-[11px]">{t("assumedNeedsReview.urgentCount", { count: urgentCount })}</Badge>}
                <Badge variant="secondary" className="shrink-0 tabular-nums">{g.items.length}</Badge>
                {isOpen ? <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />}
              </button>
              {isOpen && (
                <div className="space-y-2 border-t border-border p-3">
                  <ul className="space-y-1.5">
                    {shown.map((n) => (
                      <li key={n.id} className={cn("flex flex-col gap-2 rounded-lg border border-border p-2.5 sm:flex-row sm:items-start", selected.has(n.id) && "border-primary bg-primary/[0.03]")}>
                        <Checkbox checked={selected.has(n.id)} onCheckedChange={(v) => toggleSelected(n.id, v === true)} className="mt-0.5"
                          aria-label={t("assistantTab.review.selectNeed", { title: lbl(n) })} />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium">
                            {lbl(n)}{" "}
                            <Badge variant="outline" className="ml-1 text-[11px]">{t(`matchOpportunities.category.${n.category}`, n.category)}</Badge>
                            {n.priority === 1 && <Badge className="ml-1 text-[11px]">{t("needSuggestions.urgent")}</Badge>}
                          </p>
                          {n.reason && <p className="mt-0.5 text-xs text-muted-foreground">{rsn(n)}</p>}
                        </div>
                        <div className="flex shrink-0 gap-1.5">
                          <Button size="sm" className="h-9 sm:h-7 flex-1 sm:flex-none gap-1 text-xs" disabled={busy === n.id} onClick={() => void accept(n)}>
                            <Plus className="h-3.5 w-3.5" />{t("needSuggestions.add")}
                          </Button>
                          {/* Le besoin existait mais il est déjà couvert : gardé, marqué pourvu (PA, 28/12). */}
                          <Button size="sm" variant="outline" className="h-9 sm:h-7 flex-1 sm:flex-none gap-1 text-xs" disabled={busy === n.id}
                            title={t("assumedNeedsReview.alreadyMetHint")} onClick={() => void alreadyMet(n)}>
                            <CheckCheck className="h-3.5 w-3.5" />{t("assumedNeedsReview.alreadyMet")}
                          </Button>
                          <Button size="sm" variant="ghost" className="h-9 sm:h-7 shrink-0 text-xs" disabled={busy === n.id}
                            onClick={() => void dismiss([n.id], g.questId)} aria-label={t("needSuggestions.dismiss")}>
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap items-center gap-2">
                    {g.items.length > SHOWN && (
                      <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={() => setExpanded((e) => ({ ...e, [g.questId]: !e[g.questId] }))}>
                        {expanded[g.questId] ? t("assumedNeedsReview.less") : t("assumedNeedsReview.more", { count: g.items.length - SHOWN })}
                      </Button>
                    )}
                    {g.items.length > 1 && (
                      <Button size="sm" className="h-8 gap-1 text-xs" disabled={busy === g.questId} onClick={() => void acceptAll(g)}>
                        <Plus className="h-3.5 w-3.5" />{t("needSuggestions.addAll", { count: g.items.length })}
                      </Button>
                    )}
                    <Button size="sm" variant="outline" className="h-8 text-xs" disabled={busy === g.questId}
                      onClick={() => void dismiss(g.items.map((n) => n.id), g.questId)}>
                      {t("assumedNeedsReview.dismissAll")}
                    </Button>
                    {busy === `more:${g.questId}` && (
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />{t("needSuggestions.detecting")}</span>
                    )}
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button size="icon" variant="ghost" className="ml-auto h-8 w-8" aria-label={t("assumedNeedsReview.otherActions")}>
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem disabled={busy === `more:${g.questId}`} onSelect={() => void more(g.questId, true)}>
                          <RefreshCw className="mr-2 h-3.5 w-3.5" />{t("needSuggestions.renew")}
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => void stop(g.questId)}>{t("needSuggestions.stop")}</DropdownMenuItem>
                        <DropdownMenuItem asChild><Link to={`/quests/${g.questId}?tab=opportunities`}>{t("assumedNeedsReview.openQuest")}</Link></DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {visible.length > limit && (
        <Button variant="outline" size="sm" className="w-full" onClick={() => setLimit((l) => l + QUESTS_SHOWN)}>
          {t("assumedNeedsReview.moreQuests", { count: Math.min(QUESTS_SHOWN, visible.length - limit), left: visible.length - limit })}
        </Button>
      )}
      {selected.size > 0 && (
        <BulkBar count={selected.size} busy={bulkBusy} onClear={() => setSelected(new Set())}
          actions={[
            { label: t("assistantTab.review.addSelected", { count: selected.size }), icon: "plus", onClick: () => void bulk("add") },
            { label: t("assistantTab.review.metSelected", { count: selected.size }), icon: "done", variant: "outline", onClick: () => void bulk("met") },
            { label: t("assistantTab.review.dismissSelected", { count: selected.size }), icon: "x", variant: "ghost", onClick: () => void bulk("dismiss") },
          ]} />
      )}
      </>
      )}
    </section>
  );
}
