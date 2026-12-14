import i18n from "@/i18n/config";
import { XP_EVENT_TYPES } from "@/lib/xpRewards";
export { XP_EVENT_TYPES, XP_REWARDS, COMMENT_UPVOTE_DAILY_XP_CAP, CREDIT_TX_TYPES } from "@/lib/xpRewards";
export type { XpEventType, CreditTxType } from "@/lib/xpRewards";
// ─── XP Level Thresholds (Regenerative Collaboration Ladder) ─
export const XP_LEVEL_THRESHOLDS = [
  { level: 1,  minXp: 0 },
  { level: 2,  minXp: 25 },
  { level: 3,  minXp: 75 },
  { level: 4,  minXp: 150 },
  { level: 5,  minXp: 250 },
  { level: 6,  minXp: 400 },
  { level: 7,  minXp: 600 },
  { level: 8,  minXp: 900 },
  { level: 9,  minXp: 1_300 },
  { level: 10, minXp: 2_000 },
  { level: 11, minXp: 3_000 },
  { level: 12, minXp: 4_500 },
  { level: 13, minXp: 6_500 },
  { level: 14, minXp: 9_000 },
  { level: 15, minXp: 12_000 },
];

export const LEVEL_LABELS: Record<number, string> = {
  1: "Spore",
  2: "Seed",
  3: "Seedling",
  4: "Rooted",
  5: "Sprout",
  6: "Mycelium",
  7: "Pollinator",
  8: "Cultivator",
  9: "Harvester",
  10: "Catalyst",
  11: "Weaver",
  12: "Ecosystem Builder",
  13: "Keystone",
  14: "Steward",
  15: "Forest Guardian",
};

export const LEVEL_DESCRIPTIONS: Record<number, string> = {
  1: "Curious presence. Exploring the ecosystem.",
  2: "First interactions and contributions.",
  3: "Growing participation in quests or guilds.",
  4: "Engaged in at least one collaborative structure.",
  5: "Consistent contributor.",
  6: "Connects people and ideas.",
  7: "Enables cross-guild collaboration.",
  8: "Launches initiatives and supports growth.",
  9: "Delivers value regularly.",
  10: "Sparks multi-actor projects.",
  11: "Connects territories or ecosystems.",
  12: "Structures long-term initiatives.",
  13: "Stabilizes collaborative networks.",
  14: "Protects the commons.",
  15: "Embodies long-term systemic impact.",
};

export function computeLevelFromXp(xpTotal: number): number {
  let level = 1;
  for (const t of XP_LEVEL_THRESHOLDS) {
    if (xpTotal >= t.minXp) level = t.level;
  }
  return level;
}

// ─── Credit Earning Rules ───────────────────────────────────
export const CREDIT_EARN_RULES: Record<string, number> = {
  QUEST_APPROVED: 5,
  MONTHLY_QUEST_STREAK: 5,
  STEWARDSHIP_DUTY: 10,
  COURSE_LONG_COMPLETED: 3,
  MODERATION_RESOLVED: 2,
};

// ─── Credit Spending Costs ──────────────────────────────────
export const CREDIT_COSTS = {
  EXTRA_QUEST_CREATION: 10,
  EXTRA_POD_CREATION: 5,
  BOOST_QUEST_VISIBILITY: 15,
  BOOST_SERVICE_VISIBILITY: 15,
  FEATURE_QUEST_7D: 40,
  BOOST_GUILD_EXPLORE: 12,
  BOOST_COURSE: 8,
  ENABLE_AI_PRO_SESSION: 5,
  REDUCE_COMMISSION_BY_1_PERCENT: 25,
} as const;

// ─── Platform Credit Bundles (purchasable via Stripe) ────────────────
export const CREDIT_BUNDLES = [
  { code: "STARTER_100", credits: 100, priceEur: 4, get label() { return i18n.t("uiXpCreditsConfig.starter"); }, stripePriceId: "price_1SzRJsBttrYxqJqzDOZdcEfR" },
  { code: "CREATOR_300", credits: 300, priceEur: 10, get label() { return i18n.t("uiXpCreditsConfig.creator"); }, stripePriceId: "price_1SzRJtBttrYxqJqz6Uwn7fN8" },
  { code: "CATALYST_1000", credits: 1000, priceEur: 25, get label() { return i18n.t("uiXpCreditsConfig.catalyst"); }, stripePriceId: "price_1SzRJuBttrYxqJqzUnFTnprq" },
] as const;

export type CreditBundleCode = (typeof CREDIT_BUNDLES)[number]["code"];

/** @deprecated Use useCoinsRate() hook instead — reads from cooperative_settings */
export const COIN_EUR_RATE = 0.04;

/** Fallback rate used when cooperative_settings cannot be fetched */
export const COINS_EUR_RATE_FALLBACK = 1;

/** Coins per € (inverse of rate) */
export const coinsPerEur = (rate: number) => Math.round(1 / rate);

/** Format Coins with € equivalent */
export const formatCoins = (coins: number, rate: number = COINS_EUR_RATE_FALLBACK) =>
  `🟩 ${coins.toLocaleString()} Coins (≈ €${(coins * rate).toFixed(2)})`;

// ─── Plan Codes ─────────────────────────────────────────────
export const PLAN_CODES = {
  FREE: "FREE",
  PRO: "PRO",
  TERRITORY_BUILDER: "TERRITORY_BUILDER",
  // Legacy (hidden, kept for existing subscribers)
  STARTER: "STARTER",
  CREATOR: "CREATOR",
  CATALYST: "CATALYST",
  VISIONARY: "VISIONARY",
} as const;

export type PlanCode = (typeof PLAN_CODES)[keyof typeof PLAN_CODES];

export const PLAN_ORDER: PlanCode[] = ["FREE", "PRO", "TERRITORY_BUILDER"];

/** Legacy plan codes — hidden from new signups, kept for auto-migration */
export const LEGACY_PLAN_CODES = ["STARTER", "CREATOR", "CATALYST", "VISIONARY"] as const;

/** Map legacy plans → new tier for auto-migration at renewal */
export const PLAN_MIGRATION_MAP: Record<string, string> = {
  STARTER: "PRO",
  CREATOR: "PRO",
  CATALYST: "PRO",
  VISIONARY: "TERRITORY_BUILDER",
};

// ─── Ecosystem Treasury Allocation Model ────────────────────
/**
 * Répartition du surplus annuel. Décision PA du 2026-12-15 : c'est une proposition soumise à l'assemblée générale,
 * pas un engagement ; toute page qui l'affiche le dit (`cooperativeSurplus.proposal`). Seule source de ces chiffres.
 */
export const TREASURY_ALLOCATION = {
  REINVESTMENT: { percent: 40, labelKey: "uiXpCreditsConfig.reinvestmentReserve", get label() { return i18n.t("uiXpCreditsConfig.reinvestmentReserve"); } },
  SHAREHOLDERS: { percent: 30, labelKey: "uiXpCreditsConfig.shareholderDistribution", get label() { return i18n.t("uiXpCreditsConfig.shareholderDistribution"); } },
  ECOSYSTEM: { percent: 20, labelKey: "uiXpCreditsConfig.ecosystemTreasury", get label() { return i18n.t("uiXpCreditsConfig.ecosystemTreasury"); } },
  SOLIDARITY: { percent: 10, labelKey: "uiXpCreditsConfig.solidarityNewTerritories", get label() { return i18n.t("uiXpCreditsConfig.solidarityNewTerritories"); } },
} as const;

export type TreasuryPool = keyof typeof TREASURY_ALLOCATION;
/** Les quatre parts du surplus, dans l'ordre d'affichage. */
export const TREASURY_POOLS: readonly TreasuryPool[] = ["REINVESTMENT", "SHAREHOLDERS", "ECOSYSTEM", "SOLIDARITY"];

// ─── Cross-Territory XP Bonus ───────────────────────────────
/** Flat bonus when contributing outside primary territory */
export const CROSS_TERRITORY_XP_BONUS = 0.10; // +10%

// ─── XP Reputation Tiers ────────────────────────────────────
/**
 * Paliers de réputation par niveau XP, pour les pages d'accueil. L'XP mesure la réputation et ne donne aucun droit de
 * gouvernance (décision PA D3 du 2026-12-15) : ces paliers décrivent ce que la personne fait, jamais ce qu'elle peut voter.
 */
export const XP_REPUTATION_TIERS = [
  { levels: "1–4", get label() { return i18n.t("uiXpCreditsConfig.tierDiscover"); }, get description() { return i18n.t("uiXpCreditsConfig.tierDiscoverDesc"); } },
  { levels: "5–8", get label() { return i18n.t("uiXpCreditsConfig.tierContribute"); }, get description() { return i18n.t("uiXpCreditsConfig.tierContributeDesc"); } },
  { levels: "9–12", get label() { return i18n.t("uiXpCreditsConfig.tierStructure"); }, get description() { return i18n.t("uiXpCreditsConfig.tierStructureDesc"); } },
  { levels: "13–15", get label() { return i18n.t("uiXpCreditsConfig.tierAnchor"); }, get description() { return i18n.t("uiXpCreditsConfig.tierAnchorDesc"); } },
] as const;

// ─── Grace Period ───────────────────────────────────────────
/** Number of days new users can play without spending Platform Credits */
export const GRACE_PERIOD_DAYS = 30;

// ─── Steward Tiers ($CTG) ───────────────────────────────────
export const STEWARD_TIERS = [
  { key: "seedling",   get label() { return i18n.t("uiXpCreditsConfig.seedling"); },   minLifetime: 0,    icon: "🌱", color: "#16A34A" },
  { key: "cultivator", get label() { return i18n.t("uiXpCreditsConfig.cultivator"); }, minLifetime: 100,  icon: "🌿", color: "#15803D" },
  { key: "steward",    get label() { return i18n.t("uiXpCreditsConfig.steward"); },    minLifetime: 500,  icon: "🌳", color: "#166534" },
  { key: "guardian",   get label() { return i18n.t("uiXpCreditsConfig.guardian"); },   minLifetime: 2000, icon: "🏔", color: "#14532D" },
] as const;

export type StewardTierKey = (typeof STEWARD_TIERS)[number]["key"];

export function getStewardTier(lifetimeEarned: number) {
  return [...STEWARD_TIERS].reverse().find(t => lifetimeEarned >= t.minLifetime) ?? STEWARD_TIERS[0];
}

export function getNextStewardTier(lifetimeEarned: number) {
  const current = getStewardTier(lifetimeEarned);
  const idx = STEWARD_TIERS.findIndex(t => t.key === current.key);
  return idx < STEWARD_TIERS.length - 1 ? STEWARD_TIERS[idx + 1] : null;
}

// ─── Dual Economy Constants ─────────────────────────────────
export const ECONOMY_LABELS = {
  moneyDisclaimer: "Quest pools are funded in Coins (fiat-backed) and/or $CTG. Platform Credits are never used for quest compensation.",
  creditsDisclaimer: "Platform Credits are non-monetary feature-fuel. They power gamification, quotas, and platform actions. They cannot be exchanged for Coins or used for quest payouts.",
  coinsDisclaimer: "Coins are fiat-backed mission units. Earned from funded quests and withdrawable to fiat via Stripe Connect.",
  upgradePrompt: "Unlock more space for your creative and impact work. Upgrade your plan or use Platform Credits.",
  demurrageNotice: "Inactive Platform Credits are gradually redistributed to the ecosystem treasury (1%/month).",
  creditsNature: "🔷 Platform Credits — feature fuel for quotas, boosts, and gamification. Non-monetary. Never used for quest compensation.",
  coinsNature: "🟩 Coins — fiat-backed mission value. Fund quests, earn from contributions, withdraw to fiat. No demurrage.",
  xpNature: "⭐ XP — your reputation level. Cumulative & permanent. Reflects who you are becoming. Never decays, never purchased.",
  ctgNature: "🌱 $CTG — earned by contributing. Circulates with 1%/month demurrage. Frozen from demurrage while in quest escrow. Not fiat-backed.",
  sharesNature: "Stewardship participation — long-term commitment to the platform's mission.",
} as const;
