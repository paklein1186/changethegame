/**
 * Les pistes en bas de Pi (décision de PA, 2026-12-13) : calculées pour la personne au lieu de cinq catégories fixes
 * et identiques pour tous (dont des pages retirées : jalons, achat d'XP, offres d'emploi). Dans l'ordre :
 * - « Ici » : sur une page de quête ou de guilde, ce qu'on peut demander à Pi à son sujet ;
 * - « À traiter » : ce qui attend la personne (home_pending_actions) ;
 * - « Mes parcours » : l'étape suivante de chaque parcours (my_journeys) ;
 * - « Pistes » : qui pourrait aider ses quêtes, où ses compétences servent (get_opportunities) ;
 * - « Explorer » : les liens généraux, seule piste qui ne dépend pas de la personne.
 * Une piste vide n'apparaît pas. Ce module ne fait que composer : les données viennent des requêtes partagées.
 */
import type { PendingAction } from "@/lib/pendingActions";
import { pendingHref } from "@/lib/pendingActions";
import { nextStep, stepHref, type Journey } from "@/lib/journeys";

export type PathAction =
  | { kind: "navigate"; label: string; hint?: string | null; route: string }
  | { kind: "prompt"; label: string; prompt: string };

export interface PiPath { id: "here" | "pending" | "journeys" | "leads" | "explore"; label: string; actions: PathAction[] }

export interface LeadRow {
  direction: "you_can_help" | "help_for_you" | "platform";
  quest_id: string;
  quest_title: string;
  need_label: string;
  helper_name: string | null;
  my_verdict: string | null;
}

type T = (key: string, opts?: Record<string, unknown>) => string;

export interface PiPathsInput {
  t: T;
  userId: string;
  context?: { type: string; id: string | null; name?: string | null } | null;
  pending?: PendingAction[];
  journeys?: Journey[];
  leads?: LeadRow[] | null;
  max?: number;
}

function herePath(t: T, ctx: PiPathsInput["context"]): PiPath | null {
  if (!ctx?.id || (ctx.type !== "quest" && ctx.type !== "guild")) return null;
  const name = ctx.name ?? "";
  const p = (key: string) => ({ kind: "prompt" as const, label: t(`piPaths.here.${ctx.type}.${key}`), prompt: t(`piPaths.here.${ctx.type}.${key}Prompt`, { name, id: ctx.id }) });
  const actions = ctx.type === "quest"
    ? [p("summary"), p("whoCouldHelp"), p("needs"), p("update")]
    : [p("summary"), p("questsNeedingHelp"), p("whoToMeet")];
  return { id: "here", label: t("piPaths.here.label"), actions };
}

export function buildPiPaths({ t, userId, context, pending = [], journeys = [], leads, max = 6 }: PiPathsInput): PiPath[] {
  const paths: PiPath[] = [];
  const here = herePath(t, context);
  if (here) paths.push(here);

  if (pending.length) {
    paths.push({
      id: "pending",
      label: t("piPaths.pending", { count: pending.reduce((n, a) => n + a.total, 0) }),
      actions: pending.slice(0, max).map((a) => ({
        kind: "navigate", label: t(`homePending.kinds.${a.kind}`, { count: a.total }), hint: a.context_name, route: pendingHref(a),
      })),
    });
  }

  const steps = journeys.flatMap((j) => {
    const next = nextStep(j);
    const href = next ? stepHref(j, next, userId) : null;
    if (!next || !href) return [];
    const suffix = j.context_type === "PROFILE" || j.context_type === "DRAFT" ? "_own" : "";
    return [{
      kind: "navigate" as const,
      label: t(`myJourneys.steps.${j.journey}.${next.key}`),
      hint: t(`myJourneys.titles.${j.journey}${suffix}`, { name: j.context_name ?? "", ref: j.ref_name ?? "" }),
      route: href,
    }];
  });
  if (steps.length) paths.push({ id: "journeys", label: t("piPaths.journeys"), actions: steps.slice(0, max) });

  const open = (leads ?? []).filter((l) => l.my_verdict !== "not_relevant" && l.direction !== "platform");
  const forMe = open.filter((l) => l.direction === "help_for_you");
  const iCanHelp = open.filter((l) => l.direction === "you_can_help");
  const leadActions: PathAction[] = [];
  const seenQuest = new Set<string>();
  for (const l of [...forMe, ...iCanHelp]) {
    if (seenQuest.has(`${l.direction}:${l.quest_id}`)) continue;
    seenQuest.add(`${l.direction}:${l.quest_id}`);
    leadActions.push(l.direction === "help_for_you"
      ? { kind: "navigate", label: t("piPaths.leads.helpFor", { name: l.helper_name ?? "?", quest: l.quest_title }), hint: l.need_label, route: `/quests/${l.quest_id}?tab=explore#opportunites` }
      : { kind: "navigate", label: t("piPaths.leads.youCanHelp", { quest: l.quest_title }), hint: l.need_label, route: `/quests/${l.quest_id}` });
    if (leadActions.length >= max - 1) break;
  }
  // La piste existe toujours (ses données ne se chargent qu'à son ouverture) : au moins « toutes les pistes ».
  leadActions.push({ kind: "navigate", label: t("piPaths.leads.all"), route: "/explore?tab=matchmaker" });
  paths.push({ id: "leads", label: t("piPaths.leads.label"), actions: leadActions });

  paths.push({
    id: "explore",
    label: t("piPaths.explore.label"),
    actions: [
      { kind: "navigate", label: t("piPaths.explore.quests"), route: "/explore?tab=quests" },
      { kind: "navigate", label: t("piPaths.explore.guilds"), route: "/explore?tab=entities" },
      { kind: "navigate", label: t("piPaths.explore.territories"), route: "/territories" },
      { kind: "navigate", label: t("piPaths.explore.people"), route: "/explore/users" },
      { kind: "navigate", label: t("piPaths.explore.courses"), route: "/explore?tab=courses" },
      { kind: "navigate", label: t("piPaths.explore.search"), route: "/search" },
    ],
  });
  return paths;
}
