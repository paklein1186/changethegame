import i18n from "@/i18n/config";
import { useTranslation } from "react-i18next";
/**
 * ContextualHint System — Option A
 *
 * Three components to drop anywhere in the app:
 *  • <SectionBanner>  — dismissable callout at the top of a page/section
 *  • <HintTooltip>    — (?) icon beside any label that opens a popover on hover/click
 *  • <EmptyHint>      — persona-aware zero-state card when a section has no content
 *
 * Dismissal is stored in localStorage under "ctg-dismissed-hints".
 * Reset by calling clearAllHints() or via Settings.
 *
 * Usage:
 *   import { SectionBanner, HintTooltip, EmptyHint } from "@/components/onboarding/ContextualHint";
 *
 *   <SectionBanner id="explore-intro" title="Discover the network" body="..." />
 *   <HintTooltip id="explore-ovn" content="Open Value Network: tracks contributions..." />
 *   <EmptyHint id="work-quests-empty" persona={persona} messages={PERSONA_MESSAGES} cta="Browse missions" to="/explore?tab=quests" />
 */

import { useState, useCallback } from "react";
import { X, Info, Lightbulb, ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import type { PersonaType } from "@/lib/personaLabels";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

// ── Storage helpers (Supabase-backed) ──────────────────────────

const LS_KEY = "ctg-dismissed-hints";

function getLSSet(): Set<string> {
  try {
    const raw = localStorage.getItem(LS_KEY);
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch { return new Set(); }
}

function addToLS(id: string) {
  const s = getLSSet(); s.add(id);
  localStorage.setItem(LS_KEY, JSON.stringify([...s]));
}

/** Reset both localStorage and Supabase dismissed_hints for the current user */
export async function clearAllHints(userId?: string) {
  localStorage.removeItem(LS_KEY);
  if (userId) {
    await supabase
      .from("profiles")
      .update({ dismissed_hints: [] } as any)
      .eq("user_id", userId);
  }
}

function useDismissedHints() {
  const { session } = useAuth();
  const userId = session?.user?.id;
  const queryClient = useQueryClient();

  const { data: remoteHints } = useQuery({
    queryKey: ["dismissed-hints", userId],
    enabled: !!userId,
    staleTime: Infinity,
    queryFn: async () => {
      const { data } = await supabase
        .from("profiles")
        .select("dismissed_hints")
        .eq("user_id", userId!)
        .maybeSingle();
      const remote = (data?.dismissed_hints as string[]) ?? [];
      const merged = new Set([...getLSSet(), ...remote]);
      localStorage.setItem(LS_KEY, JSON.stringify([...merged]));
      return remote;
    },
  });

  const { mutate: persistRemote } = useMutation({
    mutationFn: async (id: string) => {
      if (!userId) return;
      const current = (remoteHints ?? []) as string[];
      if (current.includes(id)) return;
      await supabase
        .from("profiles")
        .update({ dismissed_hints: [...current, id] } as any)
        .eq("user_id", userId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["dismissed-hints", userId] });
    },
  });

  return { remoteHints, persistRemote };
}

export function useIsDismissed(id: string) {
  const [lsDismissed, setLsDismissed] = useState(() => getLSSet().has(id));
  const { remoteHints, persistRemote } = useDismissedHints();

  const remoteDismissed = (remoteHints ?? []).includes(id);
  const dismissed = lsDismissed || remoteDismissed;

  const dismiss = useCallback(() => {
    addToLS(id);
    setLsDismissed(true);
    persistRemote(id);
  }, [id, persistRemote]);

  return { dismissed, dismiss };
}

// ── End of storage helpers ──────────────────────────────────────

// ─── SectionBanner ───────────────────────────────────────────────────────────

interface SectionBannerProps {
  id: string;
  title: string;
  body: string;
  cta?: { label: string; to: string };
  variant?: "info" | "tip" | "economy";
  className?: string;
}

export function SectionBanner({
  id,
  title,
  body,
  cta,
  variant = "info",
  className,
}: SectionBannerProps) {
  const { t } = useTranslation();
  const { dismissed, dismiss } = useIsDismissed(id);

  if (dismissed) return null;

  const variantStyles = {
    info: {
      wrapper: "bg-primary/5 border-primary/20",
      icon: <Info className="h-5 w-5 text-primary shrink-0 mt-0.5" />,
      titleClass: "text-foreground",
    },
    tip: {
      wrapper: "bg-warning/10  border-warning/30 ",
      icon: <Lightbulb className="h-5 w-5 text-warning-foreground shrink-0 mt-0.5" />,
      titleClass: "text-warning-foreground ",
    },
    economy: {
      wrapper: "bg-success/10  border-success/30 ",
      icon: <span className="text-lg shrink-0 mt-0.5">🌱</span>,
      titleClass: "text-success-foreground ",
    },
  }[variant];

  return (
    <div
      className={cn(
 "relative flex items-start gap-3 rounded-lg border p-4 my-4",
        variantStyles.wrapper,
        className
      )}
    >
      {variantStyles.icon}
      <div className="flex-1 min-w-0">
        <p className={cn("text-sm font-semibold leading-tight", variantStyles.titleClass)}>
          {title}
        </p>
        <p className="text-sm text-muted-foreground mt-1 leading-relaxed">{body}</p>
        {cta && (
          <Link
            to={cta.to}
            className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline mt-2"
          >
            {cta.label} <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>
      <button
        onClick={dismiss}
        className="shrink-0 p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
        aria-label={t("uiContextualHint.dismissHint")}
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

// ─── HintTooltip ─────────────────────────────────────────────────────────────

interface HintTooltipProps {
  content: string;
  learnMore?: string;
  className?: string;
}

export function HintTooltip({ content, learnMore, className }: HintTooltipProps) {
  const { t } = useTranslation();
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          className={cn(
 "inline-flex items-center justify-center h-4 w-4 rounded-full bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground transition-colors",
            className
          )}
          aria-label={t("uiContextualHint.moreInfo")}
        >
          <Info className="h-3 w-3" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 text-sm" side="top" align="center">
        <p className="text-muted-foreground leading-relaxed">{content}</p>
        {learnMore && (
          <Link
            to={learnMore}
            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline mt-2"
          >
            {t("uiContextualHint.learnMore")} <ArrowRight className="h-3 w-3" />
          </Link>
        )}
      </PopoverContent>
    </Popover>
  );
}

// ─── EmptyHint ───────────────────────────────────────────────────────────────

type PersonaMessages = Partial<Record<PersonaType | "DEFAULT", string>>;

interface EmptyHintProps {
  id: string;
  messages: PersonaMessages;
  persona: PersonaType;
  cta: string;
  to: string;
  icon?: React.ReactNode;
  className?: string;
}

export function EmptyHint({
  id: _id,
  messages,
  persona,
  cta,
  to,
  icon,
  className,
}: EmptyHintProps) {
  const message = messages[persona] ?? messages["DEFAULT"] ?? "";

  return (
    <div
      className={cn(
 "flex flex-col items-center justify-center text-center py-12 px-6 rounded-xl border border-dashed border-border bg-muted/30",
        className
      )}
    >
      {icon && (
        <div className="text-3xl mb-4">{icon}</div>
      )}
      <p className="text-sm text-muted-foreground max-w-md leading-relaxed mb-4">
        {message}
      </p>
      <div>
        <Button asChild variant="outline" size="sm">
          <Link to={to}>
            {cta} <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
          </Link>
        </Button>
      </div>
    </div>
  );
}

// ─── Pre-built hint library ───────────────────────────────────────────────────

export const HINTS = {

  // ── Section banners ──────────────────────────────────────────────────────

  banners: {

    home: {
      id: "home-intro",
      variant: "info" as const,
      get title() { return i18n.t("uiContextualHint.yourMissionControl"); },
      get body() { return i18n.t("uiContextualHint.homeIntroBody"); },
    },

    explore: {
      id: "explore-intro",
      variant: "tip" as const,
      get title() { return i18n.t("uiContextualHint.theFullMapOfTheNetwork"); },
      get body() { return i18n.t("hintsCatalog.banners.explore.body"); },
    },

    feed: {
      id: "feed-intro",
      variant: "info" as const,
      get title() { return i18n.t("uiContextualHint.oneStreamTheWholeNetwork"); },
      get body() { return i18n.t("hintsCatalog.banners.feed.body"); },
    },

    work: {
      id: "work-intro",
      variant: "tip" as const,
      get title() { return i18n.t("uiContextualHint.yourPersonalWorkshop"); },
      get body() { return i18n.t("hintsCatalog.banners.work.body"); },
    },

    network: {
      id: "network-intro",
      variant: "info" as const,
      get title() { return i18n.t("uiContextualHint.yourRelationalCapital"); },
      get body() { return i18n.t("hintsCatalog.banners.network.body"); },
    },

    guildFirst: {
      id: "guild-first-visit",
      variant: "tip" as const,
      get title() { return i18n.t("uiContextualHint.youReVisitingAGuild"); },
      get body() { return i18n.t("hintsCatalog.banners.guildFirst.body"); },
    },

    questFirst: {
      id: "quest-first-visit",
      variant: "tip" as const,
      get title() { return i18n.t("uiContextualHint.aQuestIsABoundedAction"); },
      get body() { return i18n.t("hintsCatalog.banners.questFirst.body"); },
    },

    territoryFirst: {
      id: "territory-first-visit",
      variant: "tip" as const,
      get title() { return i18n.t("uiContextualHint.aTerritoryIsALivingPlace"); },
      get body() { return i18n.t("hintsCatalog.banners.territoryFirst.body"); },
    },

    agents: {
      id: "agents-intro",
      variant: "info" as const,
      get title() { return i18n.t("uiContextualHint.aiAgentsAmplifyYourTeam"); },
      get body() { return i18n.t("hintsCatalog.banners.agents.body"); },
    },

    walletFirst: {
      id: "wallet-first-visit",
      variant: "economy" as const,
      get title() { return i18n.t("uiContextualHint.thePlatformHas5ValueLayers"); },
      get body() { return i18n.t("hintsCatalog.banners.walletFirst.body"); },
      cta: { get label() { return i18n.t("uiContextualHint.seeHowValueFlows"); }, to: "/ecosystem?tab=currencies#ovn" },
    },

    ovnFirst: {
      id: "ovn-first-visit",
      variant: "economy" as const,
      get title() { return i18n.t("uiContextualHint.theOpenValueNetworkIsYour"); },
      get body() { return i18n.t("hintsCatalog.banners.ovnFirst.body"); },
    },
  },

  // ── Tab & element tooltips ────────────────────────────────────────────────

  tooltips: {

    exploreEntities: {
      get content() { return i18n.t("hintsCatalog.tooltips.exploreEntities.content"); },
    },
    exploreQuests: {
      get content() { return i18n.t("hintsCatalog.tooltips.exploreQuests.content"); },
    },
    exploreServices: {
      get content() { return i18n.t("hintsCatalog.tooltips.exploreServices.content"); },
    },
    exploreAgents: {
      get content() { return i18n.t("hintsCatalog.tooltips.exploreAgents.content"); },
    },
    exploreHouses: {
      get content() { return i18n.t("hintsCatalog.tooltips.exploreHouses.content"); },
    },
    exploreTerritories: {
      get content() { return i18n.t("hintsCatalog.tooltips.exploreTerritories.content"); },
    },
    exploreMatchmaker: {
      get content() { return i18n.t("hintsCatalog.tooltips.exploreMatchmaker.content"); },
    },

    workTasks: {
      get content() { return i18n.t("hintsCatalog.tooltips.workTasks.content"); },
    },
    workIdeas: {
      get content() { return i18n.t("hintsCatalog.tooltips.workIdeas.content"); },
    },
    workTeams: {
      get content() { return i18n.t("hintsCatalog.tooltips.workTeams.content"); },
    },
    workBookings: {
      get content() { return i18n.t("hintsCatalog.tooltips.workBookings.content"); },
    },

    guildOVN: {
      get content() { return i18n.t("hintsCatalog.tooltips.guildOVN.content"); },
      learnMore: "/ecosystem?tab=currencies#ovn",
    },
    guildLiving: {
      get content() { return i18n.t("hintsCatalog.tooltips.guildLiving.content"); },
    },
    guildTrust: {
      get content() { return i18n.t("hintsCatalog.tooltips.guildTrust.content"); },
    },
    guildRituals: {
      get content() { return i18n.t("hintsCatalog.tooltips.guildRituals.content"); },
    },
    guildDecisions: {
      get content() { return i18n.t("hintsCatalog.tooltips.guildDecisions.content"); },
    },
    guildGraph: {
      get content() { return i18n.t("hintsCatalog.tooltips.guildGraph.content"); },
    },
    guildAI: {
      get content() { return i18n.t("hintsCatalog.tooltips.guildAI.content"); },
    },
    guildPartners: {
      get content() { return i18n.t("hintsCatalog.tooltips.guildPartners.content"); },
    },

    territoryLiving: {
      get content() { return i18n.t("hintsCatalog.tooltips.territoryLiving.content"); },
    },
    territoryEcosystem: {
      get content() { return i18n.t("hintsCatalog.tooltips.territoryEcosystem.content"); },
    },

    questXP: {
      get content() { return i18n.t("hintsCatalog.tooltips.questXP.content"); },
    },
    questCTG: {
      get content() { return i18n.t("hintsCatalog.tooltips.questCTG.content"); },
    },
    questType: {
      get content() { return i18n.t("hintsCatalog.tooltips.questType.content"); },
    },

    creditFade: {
      get content() { return i18n.t("hintsCatalog.tooltips.creditFade.content"); },
    },
    ctgToken: {
      get content() { return i18n.t("hintsCatalog.tooltips.ctgToken.content"); },
      learnMore: "/ecosystem?tab=currencies#ovn",
    },
    coins: {
      get content() { return i18n.t("hintsCatalog.tooltips.coins.content"); },
    },
    shares: {
      get content() { return i18n.t("hintsCatalog.tooltips.shares.content"); },
    },

    taskBoard: {
      get content() { return i18n.t("hintsCatalog.tooltips.taskBoard.content"); },
    },
    monOVN: {
      get content() { return i18n.t("hintsCatalog.tooltips.monOVN.content"); },
    },
    guidedPathways: {
      get content() { return i18n.t("hintsCatalog.tooltips.guidedPathways.content"); },
    },
  },

  // ── Empty states ──────────────────────────────────────────────────────────

  empty: {

    workQuests: {
      id: "work-quests-empty",
      messages: {
        get IMPACT() { return i18n.t("hintsCatalog.empty.workQuests.messages.IMPACT"); },
        get CREATIVE() { return i18n.t("hintsCatalog.empty.workQuests.messages.CREATIVE"); },
        get HYBRID() { return i18n.t("hintsCatalog.empty.workQuests.messages.HYBRID"); },
        get ORG_REP() { return i18n.t("hintsCatalog.empty.workQuests.messages.ORG_REP"); },
        get DEFAULT() { return i18n.t("hintsCatalog.empty.workQuests.messages.DEFAULT"); },
      } as PersonaMessages,
      get cta() { return i18n.t("hintsCatalog.empty.workQuests.cta"); },
      to: "/explore?tab=quests",
      icon: "🧭",
    },

    workTeams: {
      id: "work-teams-empty",
      messages: {
        get IMPACT() { return i18n.t("hintsCatalog.empty.workTeams.messages.IMPACT"); },
        get CREATIVE() { return i18n.t("hintsCatalog.empty.workTeams.messages.CREATIVE"); },
        get HYBRID() { return i18n.t("hintsCatalog.empty.workTeams.messages.HYBRID"); },
        get ORG_REP() { return i18n.t("hintsCatalog.empty.workTeams.messages.ORG_REP"); },
        get DEFAULT() { return i18n.t("hintsCatalog.empty.workTeams.messages.DEFAULT"); },
      } as PersonaMessages,
      get cta() { return i18n.t("hintsCatalog.empty.workTeams.cta"); },
      to: "/explore?tab=entities",
      icon: "⚔️",
    },

    workServices: {
      id: "work-services-empty",
      messages: {
        get IMPACT() { return i18n.t("hintsCatalog.empty.workServices.messages.IMPACT"); },
        get CREATIVE() { return i18n.t("hintsCatalog.empty.workServices.messages.CREATIVE"); },
        get HYBRID() { return i18n.t("hintsCatalog.empty.workServices.messages.HYBRID"); },
        get ORG_REP() { return i18n.t("hintsCatalog.empty.workServices.messages.ORG_REP"); },
        get DEFAULT() { return i18n.t("hintsCatalog.empty.workServices.messages.DEFAULT"); },
      } as PersonaMessages,
      get cta() { return i18n.t("hintsCatalog.empty.workServices.cta"); },
      to: "/services/new",
      icon: "🛠️",
    },

    networkFeed: {
      id: "network-feed-empty",
      messages: {
        get IMPACT() { return i18n.t("hintsCatalog.empty.networkFeed.messages.IMPACT"); },
        get CREATIVE() { return i18n.t("hintsCatalog.empty.networkFeed.messages.CREATIVE"); },
        get HYBRID() { return i18n.t("hintsCatalog.empty.networkFeed.messages.HYBRID"); },
        get DEFAULT() { return i18n.t("hintsCatalog.empty.networkFeed.messages.DEFAULT"); },
      } as PersonaMessages,
      get cta() { return i18n.t("hintsCatalog.empty.networkFeed.cta"); },
      to: "/explore",
      icon: "🌐",
    },

    guildQuests: {
      id: "guild-quests-empty",
      messages: {
        get IMPACT() { return i18n.t("hintsCatalog.empty.guildQuests.messages.IMPACT"); },
        get CREATIVE() { return i18n.t("hintsCatalog.empty.guildQuests.messages.CREATIVE"); },
        get HYBRID() { return i18n.t("hintsCatalog.empty.guildQuests.messages.HYBRID"); },
        get DEFAULT() { return i18n.t("hintsCatalog.empty.guildQuests.messages.DEFAULT"); },
      } as PersonaMessages,
      get cta() { return i18n.t("hintsCatalog.empty.guildQuests.cta"); },
      to: "/quests/new",
      icon: "⚔️",
    },

    agentsDeploy: {
      id: "agents-deploy-empty",
      messages: {
        get DEFAULT() { return i18n.t("hintsCatalog.empty.agentsDeploy.messages.DEFAULT"); },
      } as PersonaMessages,
      get cta() { return i18n.t("hintsCatalog.empty.agentsDeploy.cta"); },
      to: "/explore?tab=agents",
      icon: "🤖",
    },
  },
} as const;
