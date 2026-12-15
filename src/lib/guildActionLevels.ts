/**
 * Niveau demandé pour agir sur les décisions d'une guilde (PA, 2026-12-15 : voter = 2, proposer = 3, réglable par
 * guilde). Même règle que `guild_action_min_level` en base, qui décide : changer les deux ensemble.
 * Niveaux de `guild_member_level` : 2 adhérent, 3 actif (badge ou formule de niveau 3), 5 admin.
 */
export const ACTION_LEVELS = [2, 3, 5] as const;
export type ActionLevel = (typeof ACTION_LEVELS)[number];
export type GuildAction = "vote" | "propose";

const DEFAULT_LEVEL: Record<GuildAction, ActionLevel> = { vote: 2, propose: 3 };
const SETTING: Record<GuildAction, string> = { vote: "voteMinLevel", propose: "decisionMinLevel" };

export function guildActionMinLevel(features: unknown, action: GuildAction): ActionLevel {
  const f = (features && typeof features === "object" ? features : {}) as Record<string, unknown>;
  const saved = ACTION_LEVELS.find((level) => String(level) === String(f[SETTING[action]]));
  if (saved) return saved;
  // Choix enregistré avant les niveaux : gardé tel quel.
  if (action === "propose" && f.decisionProposerRole === "ADMIN") return 5;
  if (action === "propose" && f.decisionProposerRole === "MEMBER") return 2;
  return DEFAULT_LEVEL[action];
}
