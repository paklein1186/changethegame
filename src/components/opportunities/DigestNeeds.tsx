import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ArrowRight, HandHeart, MapPin, Users, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { selectDigestNeeds, popularityScore, type DigestMode, type DigestNeed, type Popularity } from "@/lib/digestNeeds";

interface NeedRow extends DigestNeed {
  description: string | null;
  category: string;
  quest_title: string;
  guild_name: string | null;
  territory_names: string[] | null;
  my_proposal_pending: boolean;
}

const countBy = (values: string[]) => values.reduce((m, v) => m.set(v, (m.get(v) ?? 0) + 1), new Map<string, number>());

/**
 * Besoins de quêtes poussés dans le digest (hors rapprochements personnels) : ceux des guildes de la
 * personne, les plus récents, les plus suivis ou un tirage au hasard. « Proposer mon aide » ouvre le
 * formulaire d'offre de l'onglet Besoins d'Explorer.
 */
export function DigestNeeds({ mode, seed, initialCount, expanded, onCount }: {
  mode: Exclude<DigestMode, "matches">;
  seed: number;
  initialCount: number;
  expanded: boolean;
  onCount?: (count: number) => void;
}) {
  const { t, i18n } = useTranslation();
  const currentUser = useCurrentUser();
  const [hidden, setHidden] = useState<Set<string>>(new Set());

  // Tous les besoins ouverts visibles (accès aux quêtes et démo déjà filtrés par explore_needs).
  const { data: needs = [], isLoading } = useQuery({
    queryKey: ["digest-needs", currentUser.id ?? null],
    queryFn: async (): Promise<NeedRow[]> => {
      const { data, error } = await (supabase as any).rpc("explore_needs", { p_scope: "all", p_limit: 100, p_offset: 0 });
      if (error) throw error;
      return data ?? [];
    },
    staleTime: 60_000,
  });

  // Guildes de la personne : celles dont elle est membre et celles qu'elle suit (type enregistré en majuscules
  // ou en minuscules selon l'écran qui a créé l'abonnement).
  const { data: guildIds } = useQuery({
    queryKey: ["digest-my-guild-ids", currentUser.id],
    enabled: mode === "guilds" && !!currentUser.id,
    queryFn: async () => {
      const [members, follows] = await Promise.all([
        supabase.from("guild_members").select("guild_id").eq("user_id", currentUser.id),
        supabase.from("follows").select("target_id").eq("follower_id", currentUser.id).in("target_type", ["GUILD", "guild"]),
      ]);
      return new Set<string>([...(members.data ?? []).map((r) => r.guild_id), ...(follows.data ?? []).map((r) => r.target_id)]);
    },
    staleTime: 60_000,
  });

  const questIds = useMemo(() => [...new Set(needs.map((n) => n.quest_id))], [needs]);
  const { data: popularity } = useQuery({
    queryKey: ["digest-needs-popularity", questIds.join(",")],
    enabled: mode === "popular" && questIds.length > 0,
    queryFn: async (): Promise<Popularity> => {
      const [participants, followers, proposals] = await Promise.all([
        supabase.from("quest_participants").select("quest_id").in("quest_id", questIds),
        supabase.from("follows").select("target_id").in("target_type", ["QUEST", "quest"]).in("target_id", questIds),
        (supabase as any).from("quest_proposals").select("need_id").in("need_id", needs.map((n) => n.need_id)),
      ]);
      return {
        participants: countBy((participants.data ?? []).map((r) => r.quest_id)),
        followers: countBy((followers.data ?? []).map((r) => r.target_id)),
        proposals: countBy(((proposals.data ?? []) as { need_id: string | null }[]).map((r) => r.need_id).filter((v): v is string => !!v)),
      };
    },
    staleTime: 5 * 60_000,
  });

  const selected = useMemo(
    () => selectDigestNeeds(needs, mode, { guildIds, popularity, seed }).filter((n) => !hidden.has(n.need_id)),
    [needs, mode, guildIds, popularity, seed, hidden],
  );
  useEffect(() => { onCount?.(selected.length); }, [selected.length, onCount]);
  const shown = expanded ? selected : selected.slice(0, initialCount);
  const days = (iso: string) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 86_400_000));
  const relative = new Intl.RelativeTimeFormat(i18n.language, { numeric: "auto" });

  if (isLoading || (mode === "guilds" && !!currentUser.id && !guildIds) || (mode === "popular" && questIds.length > 0 && !popularity)) {
    return <div className="grid gap-3 md:grid-cols-3"><Skeleton className="h-36" /><Skeleton className="h-36" /><Skeleton className="h-36" /></div>;
  }
  if (selected.length === 0) {
    return (
      <p className="py-3 text-sm text-muted-foreground">
        {t(`matchOpportunities.digestModes.empty.${mode}`)}{" "}
        <Link to="/explore?tab=needs&scope=all" className="text-primary hover:underline">{t("matchOpportunities.digestModes.allNeeds")}</Link>
      </p>
    );
  }

  return (
    <ul className="grid gap-3 md:grid-cols-3">
      {shown.map((n) => {
        const place = (n.territory_names ?? [])[0];
        const meta = mode === "popular" && popularity
          ? t("matchOpportunities.digestModes.interest", { count: popularityScore(n, popularity) })
          : relative.format(-days(n.created_at), "day");
        return (
          <li key={n.need_id} className="flex flex-col rounded-xl border border-border bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <h3 className="min-w-0 break-words text-sm font-semibold text-foreground">{n.title}</h3>
              <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0 text-muted-foreground"
                onClick={() => setHidden((old) => new Set(old).add(n.need_id))}
                title={t("matchOpportunities.hide")} aria-label={`${t("matchOpportunities.hide")} : ${n.title}`}>
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
            <Link to={`/quests/${n.quest_id}`} className="mt-1 text-xs font-medium text-primary hover:underline">
              {n.quest_title}{n.guild_name ? ` · ${n.guild_name}` : ""}
            </Link>
            {n.description && <p className="mt-2 line-clamp-3 flex-1 text-xs leading-relaxed text-muted-foreground">{n.description}</p>}
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
              <Badge variant="outline" className="text-[10px]">{t(`matchOpportunities.category.${n.category}`, n.category)}</Badge>
              {place && <span className="inline-flex items-center gap-0.5"><MapPin className="h-3 w-3" />{place}</span>}
              <span className="inline-flex items-center gap-0.5">{mode === "popular" && <Users className="h-3 w-3" />}{meta}</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {n.my_proposal_pending ? (
                <span className="inline-flex items-center px-1 text-xs font-medium text-primary">{t("matchOpportunities.helpOffered")}</span>
              ) : (
                <Button size="sm" variant="outline" asChild>
                  <Link to={`/explore?tab=needs&offer=${n.need_id}`}><HandHeart className="mr-1 h-3.5 w-3.5" /> {t("matchOpportunities.digestModes.offer")}</Link>
                </Button>
              )}
              <Button size="sm" variant="ghost" asChild>
                <Link to={`/quests/${n.quest_id}`}>{t("matchOpportunities.digestModes.viewQuest")} <ArrowRight className="ml-1 h-3 w-3" /></Link>
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
