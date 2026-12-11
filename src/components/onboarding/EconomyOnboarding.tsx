import i18n from "@/i18n/config";
import { useTranslation } from "react-i18next";
/**
 * Economy Onboarding — Option C
 *
 * <EconomyModal>
 *    Full-screen dialog explaining the 5-value-layer system.
 *    Trigger: first visit to /work?tab=wallet, or manually via <EconomyModal open>.
 *    Also acts as "What's new in v2" for existing users when the $CTG layer is new to them.
 *    Ends with a persona-adaptive first-step CTA.
 *
 * Usage — WalletTab.tsx:
 *   import { useEconomyModal } from "@/components/onboarding/EconomyOnboarding";
 *   const { open, close, mode, openIfNeeded } = useEconomyModal();
 *   useEffect(() => { openIfNeeded(); }, []);
 *   <EconomyModal open={open} onClose={close} mode={mode} />
 */

import { useState, useEffect, useCallback } from "react";
import { FrenchTextOverlay } from "@/components/onboarding/FrenchTextOverlay";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { PersonaType } from "@/lib/personaLabels";

// ─── Types ────────────────────────────────────────────────────────────────────

interface EconomyLayer {
  key: string;
  emoji: string;
  label: string;
  color: string;
  textColor: string;
  borderColor: string;
  badge: string;
  howEarned: string;
  howSpent: string;
  decays: boolean;
  withdrawable: boolean;
  tagline: string;
}

// ─── Economy layer definitions ────────────────────────────────────────────────

const ECONOMY_LAYERS: EconomyLayer[] = [
  {
    key: "xp",
    emoji: "⭐",
    get label() { return i18n.t("uiEconomyOnboarding.xpReputation"); },
    color: "bg-violet-100 dark:bg-violet-950/40",
    textColor: "text-violet-700 dark:text-violet-300",
    borderColor: "border-violet-200 dark:border-violet-800",
    badge: "Permanent",
    tagline: "Your contribution history. Immutable.",
    howEarned: "Joining quests, completing subtasks, governance votes, peer recognition",
    howSpent: "Unlocks governance rights and stewardship eligibility. Never clawed back on exit.",
    decays: false,
    withdrawable: false,
  },
  {
    key: "ctg",
    emoji: "🌱",
    get label() { return i18n.t("uiEconomyOnboarding.ctgContributionToken"); },
    color: "bg-emerald-100 dark:bg-emerald-950/40",
    textColor: "text-emerald-700 dark:text-emerald-300",
    borderColor: "border-emerald-200 dark:border-emerald-800",
    badge: "Commons token",
    tagline: "Earned by doing, not by buying.",
    howEarned: "Completing quests & subtasks, governance votes, meetings, mentorship, documentation",
    howSpent: "P2P transfer to collaborators. Use as quest incentive pool (frozen from demurrage in escrow). Demurrage resumes in your wallet.",
    decays: true,
    withdrawable: false,
  },
  {
    key: "coins",
    emoji: "🟩",
    get label() { return i18n.t("uiEconomyOnboarding.coinsFiatBackedMissionValue"); },
    color: "bg-teal-100 dark:bg-teal-950/40",
    textColor: "text-teal-700 dark:text-teal-300",
    borderColor: "border-teal-200 dark:border-teal-800",
    badge: "Fiat-backed",
    tagline: "Real mission value inside the network.",
    howEarned: "Quest distributions (OCU pie, equal split, or manual dispatch). Service payments. Campaign fundraising.",
    howSpent: "Received from quest contributions. Withdrawable to real € via Stripe Connect. No demurrage.",
    decays: false,
    withdrawable: true,
  },
  {
    key: "credits",
    emoji: "🔷",
    get label() { return i18n.t("uiEconomyOnboarding.platformCredits"); },
    color: "bg-cyan-100 dark:bg-cyan-950/40",
    textColor: "text-cyan-700 dark:text-cyan-300",
    borderColor: "border-cyan-200 dark:border-cyan-800",
    badge: "Fades 1%/mo",
    tagline: "Feature fuel — never for compensation.",
    howEarned: "Subscription plans, onboarding bonuses, top-up purchases",
    howSpent: "Quota expansions, visibility boosts, gamification actions. Never used for quest payouts.",
    decays: true,
    withdrawable: false,
  },
];

// ─── LocalStorage helpers ─────────────────────────────────────────────────────

const SEEN_KEY = "ctg-economy-modal-seen";
const V2_KEY = "ctg-v2-whats-new-seen";

function markSeen(key: string) {
  localStorage.setItem(key, "1");
}

function hasSeen(key: string) {
  return !!localStorage.getItem(key);
}

// ─── useEconomyModal hook ─────────────────────────────────────────────────────

export function useEconomyModal() {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"full" | "whats-new">("full");

  const openIfNeeded = useCallback(() => {
    if (!hasSeen(V2_KEY) && hasSeen(SEEN_KEY)) {
      setMode("whats-new");
      setOpen(true);
    } else if (!hasSeen(SEEN_KEY)) {
      setMode("full");
      setOpen(true);
    }
  }, []);

  const close = useCallback(() => {
    markSeen(SEEN_KEY);
    markSeen(V2_KEY);
    setOpen(false);
  }, []);

  return { open, setOpen, close, mode, openIfNeeded };
}

// ─── EconomyModal ────────────────────────────────────────────────────────────

interface EconomyModalProps {
  open: boolean;
  onClose: () => void;
  persona?: PersonaType;
  mode?: "full" | "whats-new";
}

const PERSONA_CTA: Record<PersonaType | "DEFAULT", { label: string; to: string; description: string }> = {
  IMPACT: {
    get label() { return i18n.t("uiEconomyOnboarding.findAnOpenMission"); },
    to: "/explore?tab=quests",
    get description() { return i18n.t("uiEconomyOnboarding.joinAQuestToEarnYour"); },
  },
  CREATIVE: {
    get label() { return i18n.t("uiEconomyOnboarding.exploreCreations"); },
    to: "/explore?tab=quests",
    get description() { return i18n.t("uiEconomyOnboarding.joinACreationOrLaunchYour"); },
  },
  HYBRID: {
    get label() { return i18n.t("uiEconomyOnboarding.exploreTheNetwork"); },
    to: "/explore",
    get description() { return i18n.t("uiEconomyOnboarding.discoverQuestsGuildsAndTerritoriesRelevant"); },
  },
  UNSET: {
    get label() { return i18n.t("uiEconomyOnboarding.exploreTheNetwork"); },
    to: "/explore",
    get description() { return i18n.t("uiEconomyOnboarding.discoverQuestsGuildsAndTerritoriesTo"); },
  },
  DEFAULT: {
    get label() { return i18n.t("uiEconomyOnboarding.exploreTheNetwork"); },
    to: "/explore",
    get description() { return i18n.t("uiEconomyOnboarding.discoverQuestsGuildsAndTerritoriesTo"); },
  },
};

export function EconomyModal({ open, onClose, persona = "UNSET", mode = "full" }: EconomyModalProps) {
  const { t } = useTranslation();
  const [step, setStep] = useState(0);
  const navigate = useNavigate();

  useEffect(() => {
    if (open) setStep(0);
  }, [open]);

  const isWhatsNew = mode === "whats-new";
  const layers = isWhatsNew
    ? ECONOMY_LAYERS.filter((l) => l.key === "ctg")
    : ECONOMY_LAYERS;

  const totalSteps = layers.length;
  const isLast = step === totalSteps - 1;
  const layer = layers[step];
  const cta = PERSONA_CTA[persona] ?? PERSONA_CTA.DEFAULT;

  if (!open) return null;

  return (
    <AnimatePresence>
      {open && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm"
            onClick={onClose}
          />

          {/* Panel */}
          <motion.div
            initial={{ opacity: 0, y: 40, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 40, scale: 0.97 }}
            transition={{ type: "spring", damping: 25, stiffness: 300 }}
            className="fixed inset-x-4 top-[10%] bottom-auto z-50 mx-auto max-w-lg rounded-2xl border border-border bg-card shadow-2xl overflow-hidden"
          >
            <FrenchTextOverlay>
            {/* Close */}
            <button
              onClick={onClose}
              className="absolute top-4 right-4 z-10 p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
              aria-label={t("uiEconomyOnboarding.close")}
            >
              <X className="h-5 w-5" />
            </button>

            {/* Header strip */}
            <div className="px-6 pt-6 pb-4">
              <div className="flex items-center gap-2 mb-2">
                <span className="text-2xl">💎</span>
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {isWhatsNew ? t("uiEconomyOnboarding.whatSNewMarch2026") : t("uiEconomyOnboarding.howValueWorks")}
                </span>
              </div>
              <h2 className="text-xl font-bold text-foreground">
                {isWhatsNew
                  ? t("uiEconomyOnboarding.meetCtgYourContributionToken")
                  : t("uiEconomyOnboarding.the5LayerValueSystem")}
              </h2>
              {!isWhatsNew && (
                <p className="text-sm text-muted-foreground mt-1">
                  {t("uiEconomyOnboarding.eachLayerServesADifferentPurpose")}
                </p>
              )}
            </div>

            {/* Layer card */}
            <AnimatePresence mode="wait">
              <motion.div
                key={layer.key}
                initial={{ opacity: 0, x: 30 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -30 }}
                transition={{ duration: 0.25 }}
                className={cn("mx-6 mb-4 rounded-xl border p-5", layer.borderColor, layer.color)}
              >
                {/* Title row */}
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2.5">
                    <span className="text-2xl">{layer.emoji}</span>
                    <span className={cn("text-base font-semibold", layer.textColor)}>
                      {layer.label}
                    </span>
                  </div>
                  <Badge variant="secondary" className="text-xs">
                    {layer.badge}
                  </Badge>
                </div>

                {/* Tagline */}
                <p className={cn("text-sm italic mb-4", layer.textColor, "opacity-80")}>
                  "{layer.tagline}"
                </p>

                {/* Grid */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground mb-1">{t("uiEconomyOnboarding.howYouEarnIt")}</p>
                    <p className="text-sm text-foreground leading-relaxed">{layer.howEarned}</p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground mb-1">{t("uiEconomyOnboarding.whatYouDoWithIt")}</p>
                    <p className="text-sm text-foreground leading-relaxed">{layer.howSpent}</p>
                  </div>
                </div>

                {/* Flags */}
                <div className="flex flex-wrap gap-2 mt-4 pt-3 border-t border-border/50">
                  {layer.withdrawable && (
                    <span className="text-xs text-muted-foreground">
                      {t("uiEconomyOnboarding.withdrawableToFiat")}
                    </span>
                  )}
                  {layer.decays && (
                    <span className="text-xs text-muted-foreground">
                      {t("uiEconomyOnboarding.fades1Month")}
                    </span>
                  )}
                  {!layer.withdrawable && !layer.decays && (
                    <span className="text-xs text-muted-foreground">
                      {t("uiEconomyOnboarding.notPurchasableOrTraded")}
                    </span>
                  )}
                </div>
              </motion.div>
            </AnimatePresence>

            {/* Progress dots */}
            {!isWhatsNew && (
              <div className="flex items-center justify-center gap-1.5 mb-4">
                {layers.map((_, i) => (
                  <button
                    key={i}
                    onClick={() => setStep(i)}
                    className={cn(
                      "h-1.5 rounded-full transition-all",
                      i === step ? "w-6 bg-primary" : "w-1.5 bg-muted-foreground/30"
                    )}
                  />
                ))}
              </div>
            )}

            {/* Footer */}
            <div className="px-6 pb-6">
              {isLast ? (
                <div className="space-y-3">
                  <div className="text-center">
                    <p className="text-sm text-muted-foreground mb-3">{cta.description}</p>
                    <Button
                      className="w-full"
                      onClick={() => {
                        onClose();
                        navigate(cta.to);
                      }}
                    >
                      {cta.label} <ArrowRight className="h-4 w-4 ml-1.5" />
                    </Button>
                  </div>
                  <button
                    onClick={onClose}
                    className="block w-full text-center text-xs text-muted-foreground hover:text-foreground transition-colors"
                  >
                    {t("uiEconomyOnboarding.skipForNowILlExplore")}
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between">
                  <button
                    onClick={onClose}
                    className="text-sm text-muted-foreground hover:text-foreground transition-colors"
                  >
                    {t("uiEconomyOnboarding.skip")}
                  </button>
                  <Button size="sm" onClick={() => setStep((s) => s + 1)}>
                    {t("uiEconomyOnboarding.next")} <ArrowRight className="h-3.5 w-3.5 ml-1" />
                  </Button>
                </div>
              )}
            </div>
            </FrenchTextOverlay>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
