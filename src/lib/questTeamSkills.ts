/**
 * Les compétences de l'équipe d'une quête (PA, 2026-12-14 : l'équipe d'abord), lues par `quest_team_skills` : ce que
 * chaque membre a dit apporter en la rejoignant, parmi ses compétences confirmées, avec le besoin ouvert qui lui
 * ressemble le plus. À l'écran : d'abord les besoins couverts par quelqu'un de l'équipe, puis le reste par secteur.
 */
export interface TeamSkill {
  user_id: string;
  name: string | null;
  avatar_url: string | null;
  capability_id: string;
  label: string;
  label_i18n?: Record<string, string> | null;
  sector_topic_id: string | null;
  need_id: string | null;
  need_label: string | null;
  similarity: number | null;
}

export interface TeamSkillGroups {
  byNeed: { needId: string; needLabel: string; skills: TeamSkill[] }[];
  bySector: { sectorId: string | null; skills: TeamSkill[] }[];
}

export function groupTeamSkills(rows: TeamSkill[]): TeamSkillGroups {
  const needs = new Map<string, { needId: string; needLabel: string; skills: TeamSkill[] }>();
  const sectors = new Map<string | null, TeamSkill[]>();
  for (const r of rows) {
    if (r.need_id) {
      const g = needs.get(r.need_id) ?? { needId: r.need_id, needLabel: r.need_label ?? "", skills: [] };
      g.skills.push(r);
      needs.set(r.need_id, g);
    } else {
      sectors.set(r.sector_topic_id, [...(sectors.get(r.sector_topic_id) ?? []), r]);
    }
  }
  const bestOf = (g: { skills: TeamSkill[] }) => Math.max(...g.skills.map((s) => s.similarity ?? 0));
  return {
    byNeed: [...needs.values()].sort((a, b) => bestOf(b) - bestOf(a)),
    bySector: [...sectors.entries()].map(([sectorId, skills]) => ({ sectorId, skills }))
      .sort((a, b) => (a.sectorId === null ? 1 : b.sectorId === null ? -1 : b.skills.length - a.skills.length)),
  };
}
