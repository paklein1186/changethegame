import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { capabilityLabel } from "@/lib/capabilityText";
import { translateTopicName } from "@/lib/entityLabels";
import { useTopics } from "@/hooks/useSupabaseData";
import { groupTeamSkills, type TeamSkill } from "@/lib/questTeamSkills";

/**
 * « Dans l'équipe » (PA, 2026-12-14 : l'équipe d'abord) : avant de chercher dehors, ce que les membres de la quête ont
 * dit apporter en la rejoignant, parmi leurs compétences confirmées. D'abord les besoins qu'une personne de l'équipe
 * pourrait couvrir, puis les autres compétences par secteur. Rien s'il n'y a rien : la quête garde ses pistes.
 */
export function QuestTeamSkills({ questId }: { questId: string }) {
  const { t, i18n } = useTranslation();
  const { data: rows = [] } = useQuery({
    queryKey: ["quest-team-skills", questId],
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("quest_team_skills", { p_quest_id: questId });
      // Base pas encore migrée : le bloc ne s'affiche pas.
      if (error) return [] as TeamSkill[];
      return (data ?? []) as TeamSkill[];
    },
    staleTime: 60_000,
  });
  const { data: topics } = useTopics();
  if (!rows.length) return null;
  const { byNeed, bySector } = groupTeamSkills(rows);
  const sectorName = (id: string | null) => {
    const topic = id ? (topics ?? []).find((x: any) => x.id === id) : null;
    return topic ? translateTopicName(topic.name, t) : t("questTeamSkills.otherSkills");
  };
  const person = (s: TeamSkill) => (
    <li key={`${s.user_id}:${s.capability_id}`} className="flex items-center gap-2 text-sm">
      <Avatar className="h-5 w-5"><AvatarImage src={s.avatar_url ?? undefined} /><AvatarFallback className="text-[11px]">{(s.name ?? "?").slice(0, 1)}</AvatarFallback></Avatar>
      <Link to={`/users/${s.user_id}`} className="font-medium hover:text-primary">{s.name ?? t("questTeamSkills.someone")}</Link>
      <span className="text-muted-foreground">·</span>
      <span className="min-w-0 truncate">{capabilityLabel(s, i18n.language)}</span>
    </li>
  );

  return (
    <section aria-labelledby={`team-skills-${questId}`} className="mt-4 rounded-xl border border-border bg-card p-4">
      <h3 id={`team-skills-${questId}`} className="flex items-center gap-2 font-display text-sm font-semibold">
        <Users className="h-4 w-4 text-primary" />{t("questTeamSkills.title")}
      </h3>
      <p className="mt-0.5 text-xs text-muted-foreground">{t("questTeamSkills.hint")}</p>
      {byNeed.length > 0 && (
        <div className="mt-3 space-y-2">
          {byNeed.map((n) => (
            <div key={n.needId}>
              <p className="text-xs font-medium">{t("questTeamSkills.forNeed", { need: n.needLabel })}</p>
              <ul className="mt-1 space-y-1 pl-1">{n.skills.map(person)}</ul>
            </div>
          ))}
        </div>
      )}
      {bySector.length > 0 && (
        <div className="mt-3 space-y-2">
          {byNeed.length > 0 && <p className="text-xs text-muted-foreground">{t("questTeamSkills.alsoBrings")}</p>}
          {bySector.map((g) => (
            <div key={g.sectorId ?? "none"}>
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{sectorName(g.sectorId)}</p>
              <ul className="mt-1 space-y-1 pl-1">{g.skills.map(person)}</ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
