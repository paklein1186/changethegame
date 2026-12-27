/** Quest Type (Level 1 categories) — values are stored in DB, do NOT rename */
export const QUEST_TYPES = [
  "CONTACT",
  "SERVICE",
  "ACTION",
  "PROJET",
  "EVENEMENT",
  "LIEU",
  "RESSOURCE",
  "FINANCEMENT",
  "PARTENARIAT",
  "APPRENTISSAGE",
] as const;

export type QuestType = (typeof QUEST_TYPES)[number];

/** i18n key map — use with t(`questTypes.${key}`) */
export const QUEST_TYPE_I18N_KEYS: Record<QuestType, string> = {
  CONTACT: "questTypes.CONTACT",
  SERVICE: "questTypes.SERVICE",
  ACTION: "questTypes.ACTION",
  PROJET: "questTypes.PROJET",
  EVENEMENT: "questTypes.EVENEMENT",
  LIEU: "questTypes.LIEU",
  RESSOURCE: "questTypes.RESSOURCE",
  FINANCEMENT: "questTypes.FINANCEMENT",
  PARTENARIAT: "questTypes.PARTENARIAT",
  APPRENTISSAGE: "questTypes.APPRENTISSAGE",
};

/**
 * @deprecated Use QUEST_TYPE_I18N_KEYS with useTranslation() instead.
 * Kept for backward compat in non-i18n contexts.
 */
export const QUEST_TYPE_LABELS: Record<QuestType, string> = {
  get CONTACT() { return i18n.t("commonText.label.contact"); },
  get SERVICE() { return i18n.t("commonText.label.service"); },
  get ACTION() { return i18n.t("commonText.label.action"); },
  get PROJET() { return i18n.t("commonText.label.project"); },
  get EVENEMENT() { return i18n.t("commonText.label.event"); },
  get LIEU() { return i18n.t("commonText.label.place"); },
  get RESSOURCE() { return i18n.t("commonText.label.resource"); },
  get FINANCEMENT() { return i18n.t("commonText.label.funding"); },
  get PARTENARIAT() { return i18n.t("commonText.label.partnership"); },
  get APPRENTISSAGE() { return i18n.t("commonText.label.learning"); },
};

export const QUEST_TYPE_COLORS: Record<QuestType, string> = {
  CONTACT: "bg-blue-500/10 text-blue-700 border-blue-500/30",
  SERVICE: "bg-violet-500/10 text-violet-700 border-violet-500/30",
  ACTION: "bg-success/10 text-success-foreground border-success/30",
  PROJET: "bg-warning/10 text-warning-foreground border-warning/30",
  EVENEMENT: "bg-pink-500/10 text-pink-700 border-pink-500/30",
  LIEU: "bg-teal-500/10 text-teal-700 border-teal-500/30",
  RESSOURCE: "bg-orange-500/10 text-orange-700 border-orange-500/30",
  FINANCEMENT: "bg-success/10 text-success-foreground border-success/30",
  PARTENARIAT: "bg-indigo-500/10 text-indigo-700 border-indigo-500/30",
  APPRENTISSAGE: "bg-cyan-500/10 text-cyan-700 border-cyan-500/30",
};

// ─── Quest Nature config ─────────────────────────────────────
import i18n from "i18next";
import { QuestNature } from "@/types/enums";

export const QUEST_NATURE_LABELS: Record<QuestNature, string> = {
  get IDEA() { return i18n.t("commonText.label.idea"); },
  get PROJECT() { return i18n.t("commonText.label.project"); },
  get MISSION() { return i18n.t("commonText.label.mission"); },
  get METHODOLOGY() { return i18n.t("commonText.label.methodology"); },
};

/** Repli anglais des aides `questNatureHelp.*` (src/i18n) : la méthodologie suit METHODOLOGY_DEFINITION. */
export const QUEST_NATURE_DESCRIPTIONS: Record<QuestNature, string> = {
  IDEA:        "A rough concept: share it, gather feedback, upgrade it when it's ready.",
  PROJECT:     "A collaboration carried over time with contributors: a project, a programme, an offer, a piece of research.",
  MISSION:     "A precise deliverable, with a clear budget and outcome.",
  METHODOLOGY: "A reusable way of doing things that others can apply: a workshop format, a fresco, a game, a guide, a protocol.",
};

export const QUEST_NATURE_COLORS: Record<QuestNature, string> = {
  IDEA:        "bg-gray-500/10 text-gray-400 border-gray-500/30",
  PROJECT:     "bg-violet-500/10 text-violet-700 border-violet-500/30",
  MISSION:     "bg-warning/10 text-warning-foreground border-warning/30",
  METHODOLOGY: "bg-cyan-500/10 text-cyan-700 border-cyan-500/30",
};

export const QUEST_NATURE_ICONS: Record<QuestNature, string> = {
  IDEA:        "💡",
  PROJECT:     "🔭",
  MISSION:     "💰",
  METHODOLOGY: "🧭",
};

/** Auto-detect a funded quest — used to show the Mission badge */
export function isMission(quest: {
  mission_budget_min?: number | null;
  mission_budget_max?: number | null;
  monetization_type?: string;
}): boolean {
  return !!(quest.mission_budget_min || quest.mission_budget_max)
    || quest.monetization_type === "FUNDED";
}
