import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ArrowRight, BadgeCheck, HandHeart, Loader2, MapPin, Shuffle, Sparkles, Users, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { fetchOpportunities, opportunitiesQueryKey } from "@/components/opportunities/OpportunitiesPanel";
import { capabilityLabel } from "@/lib/capabilityText";
import { selectNeedsForMe } from "@/lib/needsForMe";
import { useOfferHelp } from "@/hooks/useOfferHelp";

const FIRST = 6;

/**
 * Explorer › Besoins › « Pour moi »: open quests and their needs that one of the person's confirmed skills matches
 * (`get_opportunities('me')`, shared cache with the home digest and Pi). See `src/lib/needsForMe.ts`.
 */
export function NeedsForMe({ userId, onWiden }: { userId: string; onWiden: (scope: "me_and_guilds" | "all") => void }) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 4294967296));
  const [expanded, setExpanded] = useState(false);

  const { data: confirmedSkills, isLoading: skillsLoading } = useQuery({
    queryKey: ["my-confirmed-skill-count", userId],
    staleTime: 60_000,
    queryFn: async (): Promise<number> => {
      const { count, error } = await (supabase as any).from("capabilities")
        .select("id", { count: "exact", head: true })
        .eq("owner_type", "profile").eq("owner_id", userId).eq("status", "confirmed");
      if (error) throw error;
      return count ?? 0;
    },
  });

  const { data: matches = [], isLoading } = useQuery({
    queryKey: opportunitiesQueryKey(userId, null, "me"),
    queryFn: () => fetchOpportunities("me", null),
    staleTime: 60_000,
  });

  // Quests the person already takes part in (beyond following them) come first.
  const { data: teamQuestIds } = useQuery({
    queryKey: ["my-quest-team-ids", userId],
    staleTime: 60_000,
    queryFn: async (): Promise<Set<string>> => {
      const { data, error } = await (supabase as any).from("quest_participants")
        .select("quest_id, access_level").eq("user_id", userId);
      if (error) throw error;
      return new Set(((data ?? []) as { quest_id: string; access_level: string | null }[])
        .filter((r) => r.access_level !== "suivi").map((r) => r.quest_id));
    },
  });

  const selection = useMemo(() => selectNeedsForMe(matches, { userId, teamQuestIds, seed }), [matches, userId, teamQuestIds, seed]);
  const shown = expanded ? selection.quests : selection.quests.slice(0, FIRST);

  // Same feedback as the home digest: « Je peux aider » tells the quest's team, « Ne plus voir » hides the match everywhere.
  const feedback = useMutation({
    mutationFn: async ({ id, verdict }: { id: string; verdict: "help" | "not_relevant" }) => {
      const { error } = await (supabase as any).rpc("set_opportunity_feedback", { p_match_id: id, p_verdict: verdict });
      if (error) throw error;
      return verdict;
    },
    onSuccess: (verdict, { id }) => {
      if (verdict === "not_relevant") {
        qc.setQueriesData<{ match_id: string }[]>({ queryKey: ["opportunities"] }, (previous) => previous?.filter((o) => o.match_id !== id));
        qc.invalidateQueries({ queryKey: ["opportunity-map"] });
      }
      qc.invalidateQueries({ queryKey: ["opportunities"] });
      if (verdict === "help") toast.success(t("matchOpportunities.helpSent"));
    },
    onError: () => toast.error(t("matchOpportunities.feedbackFailed")),
  });

  // « Je peux aider » : un besoin écrit ouvre le formulaire de réponse (fiche d'apport), un besoin supposé garde le retour personnel.
  const offerHelp = useOfferHelp((matchId) => feedback.mutate({ id: matchId, verdict: "help" }));

  const skillsHref = `/users/${userId}?tab=competences`;

  if (isLoading || skillsLoading) {
    return <p className="text-sm text-muted-foreground flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> {t("needsExplore.loading")}</p>;
  }

  if (!confirmedSkills) {
    return (
      <div className="rounded-xl border border-border bg-card/50 p-8 text-center space-y-3">
        <BadgeCheck className="h-10 w-10 text-muted-foreground mx-auto" />
        <p className="text-muted-foreground max-w-xl mx-auto">{t("needsExplore.forMe.noSkills")}</p>
        {selection.awaitingConfirmation > 0 && (
          <p className="text-sm text-primary">{t("needsExplore.forMe.awaiting", { count: selection.awaitingConfirmation })}</p>
        )}
        <div className="flex flex-wrap justify-center gap-2">
          <Button size="sm" asChild><Link to={skillsHref}>{t("needsExplore.forMe.confirmSkills")}</Link></Button>
          <Button size="sm" variant="outline" onClick={() => onWiden("all")}>{t("needsExplore.widenAll")}</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">{t("needsExplore.forMe.count", { count: selection.quests.length })}</p>
        <Button variant="ghost" size="sm" className="gap-1.5" disabled={selection.quests.length <= 1}
          onClick={() => setSeed((s) => (s + 1) >>> 0)}>
          <Shuffle className="h-3.5 w-3.5" /> {t("matchOpportunities.refreshSelection")}
        </Button>
      </div>

      {selection.awaitingConfirmation > 0 && (
        <p className="text-xs rounded-md bg-primary/5 text-primary px-2.5 py-1.5 flex flex-wrap items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5 shrink-0" />
          <span>{t("needsExplore.forMe.awaiting", { count: selection.awaitingConfirmation })}</span>
          <Link to={skillsHref} className="font-medium underline underline-offset-2">{t("needsExplore.forMe.confirmSkills")}</Link>
        </p>
      )}

      {selection.quests.length === 0 ? (
        <div className="rounded-xl border border-border bg-card/50 p-8 text-center space-y-3">
          <HandHeart className="h-10 w-10 text-muted-foreground mx-auto" />
          <p className="text-muted-foreground">{t("needsExplore.forMe.empty")}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button size="sm" variant="outline" onClick={() => onWiden("me_and_guilds")}>{t("needsExplore.widenGuilds")}</Button>
            <Button size="sm" variant="outline" onClick={() => onWiden("all")}>{t("needsExplore.widenAll")}</Button>
            <Button size="sm" variant="ghost" asChild><Link to={skillsHref}>{t("needsExplore.completeSkills")}</Link></Button>
          </div>
        </div>
      ) : (
        <>
          <ul className="grid gap-3 md:grid-cols-2">
            {shown.map((q) => (
              <li key={q.questId} className="rounded-xl border border-border bg-card p-4 flex flex-col gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {q.inTeam && (
                      <Badge variant="secondary" className="text-[11px] gap-1"><Users className="h-3 w-3" /> {t("needsExplore.forMe.inTeam")}</Badge>
                    )}
                    {q.territoryNames.length > 0 && (
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <MapPin className="h-3 w-3" /> {q.territoryNames.slice(0, 3).join(", ")}
                      </span>
                    )}
                  </div>
                  <h3 className="font-semibold leading-snug text-balance">
                    <Link to={`/quests/${q.questId}`} className="hover:text-primary">{q.questTitle}</Link>
                  </h3>
                </div>
                <ul className="space-y-2">
                  {q.needs.map((n) => (
                    <li key={n.matchId} className="rounded-lg border border-border/70 bg-background p-2.5 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-medium leading-snug">{n.label}</p>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <Badge variant="outline" className="text-[10px]">{t(`matchOpportunities.category.${n.category}`, n.category)}</Badge>
                            {n.kind === "implied" && (
                              <Badge variant="secondary" className="text-[10px]" title={t("matchOpportunities.impliedHint")}>{t("matchOpportunities.implied")}</Badge>
                            )}
                          </div>
                        </div>
                        <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0 text-muted-foreground" disabled={feedback.isPending}
                          onClick={() => feedback.mutate({ id: n.matchId, verdict: "not_relevant" })}
                          title={t("matchOpportunities.hide")} aria-label={`${t("matchOpportunities.hide")} : ${n.label}`}>
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                      <p className="text-xs text-primary flex items-start gap-1.5">
                        <Sparkles className="h-3.5 w-3.5 mt-px shrink-0" />
                        <span>{t("needsExplore.forMe.viaSkill", { skill: capabilityLabel({ label: n.capabilityLabel, label_i18n: n.capabilityI18n }, i18n.language) })}</span>
                      </p>
                      <div>
                        {n.helpOffered ? (
                          <span className="text-xs font-medium text-primary">{t("matchOpportunities.helpOffered")}</span>
                        ) : (
                          <Button size="sm" className="h-7 text-xs gap-1" disabled={feedback.isPending}
                            onClick={() => offerHelp(n.matchId, n.kind)}>
                            <HandHeart className="h-3.5 w-3.5" /> {t("matchOpportunities.iCanHelp")}
                          </Button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
                <div className="mt-auto">
                  <Button size="sm" variant="outline" className="gap-1.5" asChild>
                    <Link to={`/quests/${q.questId}`}>{t("needsExplore.seeQuest")} <ArrowRight className="h-3.5 w-3.5" /></Link>
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          {selection.quests.length > FIRST && (
            <div className="flex justify-center">
              <Button variant="outline" size="sm" onClick={() => setExpanded((v) => !v)}>
                {expanded ? t("needsExplore.forMe.less") : t("needsExplore.forMe.moreQuests", { count: selection.quests.length - FIRST })}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
