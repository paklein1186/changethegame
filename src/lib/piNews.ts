/**
 * Ce que Pi a à dire en s'ouvrant (décisions de PA, 2026-12-13) : « depuis votre dernière visite » (pistes, ce que
 * l'assistant a publié ou propose, une veille passée) et ce qui est en cours (veille en retard, analyse qui attend,
 * compétences à confirmer, besoins à valider, dossier à reprendre). Tout vient de pi_news(), lu avec les droits de la
 * personne ; ce module ne fait que choisir la phrase et l'action de chaque élément.
 *
 * Quand la personne se sert d'un assistant par le connecteur (has_assistant), Pi parle de « votre assistant » et
 * propose de le relancer ; sinon Pi propose de le faire lui-même ou de brancher le connecteur (/integrer).
 */
export type PiNewsKind =
  | "matches_lead" | "matches_helper"
  | "assistant_applied" | "assistant_pending"
  | "watch_ran" | "watch_late"
  | "analysis_pending" | "skills_to_confirm" | "needs_to_validate" | "draft_to_resume";

export interface PiNewsItem {
  kind: PiNewsKind;
  n: number;
  label: string | null;
  detail: string | null;
  ref_id: string | null;
  at: string;
  fresh: boolean;
}

export interface PiNews { seen_at: string; has_assistant: boolean; items: PiNewsItem[] }

export type PiNewsAction =
  | { type: "link"; href: string; labelKey: string }
  | { type: "prompt"; prompt: string; labelKey: string }
  | { type: "analyse"; labelKey: string };

export interface PiNewsLine { textKey: string; params: Record<string, string | number>; action: PiNewsAction }

const KNOWN: PiNewsKind[] = [
  "matches_lead", "matches_helper", "assistant_applied", "assistant_pending", "watch_ran", "watch_late",
  "analysis_pending", "skills_to_confirm", "needs_to_validate", "draft_to_resume",
];

/** Ce que dit la pastille : les nouveautés depuis la dernière ouverture de Pi. */
export function freshCount(news: PiNews | null | undefined): number {
  return (news?.items ?? []).filter((i) => i.fresh && KNOWN.includes(i.kind)).length;
}

/** La phrase et l'action d'un élément ; null pour un élément inconnu (une version plus récente de la base). */
export function newsLine(item: PiNewsItem, hasAssistant: boolean, userId: string): PiNewsLine | null {
  const name = item.label ?? "";
  const n = item.n;
  switch (item.kind) {
    case "matches_lead":
      return n > 1 || !item.ref_id
        ? { textKey: "piNews.matchesLeadMany", params: { n }, action: { type: "link", href: "/explore?tab=matchmaker", labelKey: "piNews.seeLeads" } }
        : { textKey: "piNews.matchesLead", params: { quest: name }, action: { type: "link", href: `/quests/${item.ref_id}?tab=explore#opportunites`, labelKey: "piNews.seeLeads" } };
    case "matches_helper":
      return n > 1 || !item.ref_id
        ? { textKey: "piNews.matchesHelperMany", params: { n }, action: { type: "link", href: "/explore?tab=matchmaker", labelKey: "piNews.seeLeads" } }
        : { textKey: "piNews.matchesHelper", params: { quest: name }, action: { type: "link", href: `/quests/${item.ref_id}`, labelKey: "piNews.seeQuest" } };
    case "assistant_applied":
      return { textKey: "piNews.assistantApplied", params: { count: n, title: name }, action: { type: "link", href: "/work?tab=assistant", labelKey: "piNews.review" } };
    case "assistant_pending":
      return { textKey: "piNews.assistantPending", params: { count: n, title: name }, action: { type: "link", href: "/work?tab=assistant", labelKey: "piNews.review" } };
    case "watch_ran":
      return { textKey: item.detail ? "piNews.watchRanNote" : "piNews.watchRan", params: { watch: name, note: item.detail ?? "" },
        action: { type: "link", href: "/work?tab=assistant", labelKey: "piNews.review" } };
    case "watch_late":
      return hasAssistant
        ? { textKey: "piNews.watchLate", params: { watch: name }, action: { type: "link", href: "/integrer", labelKey: "piNews.relaunchWithAssistant" } }
        : { textKey: "piNews.watchLate", params: { watch: name }, action: { type: "link", href: "/integrer", labelKey: "piNews.connectAssistant" } };
    case "analysis_pending":
      return { textKey: "piNews.analysisPending", params: {}, action: { type: "analyse", labelKey: "piNews.analyseNow" } };
    case "skills_to_confirm":
      return { textKey: n > 1 ? "piNews.skillsToConfirmMany" : "piNews.skillsToConfirm", params: { n, skill: name },
        action: { type: "link", href: `/users/${userId}?tab=services`, labelKey: "piNews.confirm" } };
    case "needs_to_validate":
      return { textKey: "piNews.needsToValidate", params: { count: n, quest: name },
        // Toutes les quêtes dans Mon espace › Mon assistant (PA, 2026-12-14) : le lien vers la plus récente seule
        // laissait de côté les autres.
        action: n > 1 || !item.ref_id ? { type: "link", href: "/work?tab=assistant#besoins", labelKey: "piNews.review" }
          : { type: "link", href: `/quests/${item.ref_id}?tab=work`, labelKey: "piNews.review" } };
    case "draft_to_resume":
      return { textKey: name ? "piNews.draftToResume" : "piNews.draftToResumeUntitled", params: { name },
        action: { type: "link", href: item.ref_id ? `/integrer/${item.ref_id}` : "/integrer", labelKey: "piNews.resume" } };
    default:
      return null;
  }
}

/** Les nouveautés d'abord, puis ce qui est en cours ; au plus `max` lignes en tout. */
export function splitNews(news: PiNews | null | undefined, max = 6): { fresh: PiNewsItem[]; ongoing: PiNewsItem[] } {
  const items = (news?.items ?? []).filter((i) => KNOWN.includes(i.kind));
  const fresh = items.filter((i) => i.fresh).slice(0, max);
  const ongoing = items.filter((i) => !i.fresh).slice(0, Math.max(0, max - fresh.length));
  return { fresh, ongoing };
}

/** Une information de profil qui manque, posée comme une question (étape suivante du parcours « profil »). */
export const PROFILE_QUESTIONS = ["territory", "interests", "photo", "linkedin", "name"] as const;
