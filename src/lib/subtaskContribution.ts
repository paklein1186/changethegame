/**
 * La contribution enregistrée quand une sous-tâche passe à faite, la même partout (page de la quête, tableau de la
 * home, clôture par close_quest) : du temps (`TIME`, une demi-journée pondérée par le poids de la tâche), rattaché à
 * la sous-tâche. `contribution_logs.contribution_type` est l'enum contribution_type_enum (TIME, EXPENSES, SUPPLIES,
 * EQUIPMENT, FACILITIES, SALES, ROYALTY, FINDERS_FEE, OTHER) : un libellé de récompense comme « subtask_completed »
 * y est refusé, et la contribution n'était jamais écrite depuis la home.
 */
export interface SubtaskForContribution {
  id: string;
  title?: string | null;
  quest_id: string;
  contribution_weight?: number | string | null;
}

export function subtaskContributionRow(subtask: SubtaskForContribution, userId: string, guildId: string | null) {
  const weight = Number(subtask.contribution_weight) > 0 ? Number(subtask.contribution_weight) : 1;
  return {
    user_id: userId,
    quest_id: subtask.quest_id,
    guild_id: guildId,
    subtask_id: subtask.id,
    contribution_type: "TIME" as const,
    title: `✓ ${subtask.title ?? ""}`.slice(0, 200),
    task_type: "general",
    half_days: 1,
    base_units: 1,
    weight_factor: weight,
    weighted_units: weight,
    ip_licence: "CC-BY-SA",
  };
}
