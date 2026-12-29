/**
 * Cocher une tâche depuis une liste de travail (tableau de la home, Mon espace › Tâches) : le statut, l'état de travail
 * de la personne (`user_work_items`, que la home lit d'abord) et, pour une sous-tâche faite, sa contribution, écrite
 * une fois par personne et par sous-tâche (`subtaskContributionRow`, comme la page de la quête et close_quest).
 *
 * La base refuse une écriture sans erreur quand une règle RLS écarte la ligne : chaque écriture relit donc les lignes
 * touchées (`.select("id")`), et l'écran dit « refusé » au lieu de laisser croire que c'est fait. Mon espace ne
 * vérifiait rien, et rien ne disait qu'une tâche cochée n'avait pas été enregistrée (PA, 2026-12-15).
 */
import type { supabase as SupabaseClient } from "@/integrations/supabase/client";
import { subtaskContributionRow, type SubtaskForContribution } from "@/lib/subtaskContribution";

type Client = typeof SupabaseClient;

export type TaskStatus = "BACKLOG" | "TODO" | "IN_PROGRESS" | "DONE";
export type WorkEntityType = "personal_task" | "quest_subtask";

export type WriteOutcome =
  | { status: "ok" }
  | { status: "refused" }
  | { status: "error"; message: string };

/** Ce que dit une écriture relue : une erreur, aucune ligne (refusée par la base) ou au moins une ligne écrite. */
export function writeOutcome(res: { data: unknown; error: { message?: string } | null }): WriteOutcome {
  if (res.error) return { status: "error", message: res.error.message || "" };
  const rows = Array.isArray(res.data) ? res.data.length : res.data ? 1 : 0;
  return rows > 0 ? { status: "ok" } : { status: "refused" };
}

/** Change le statut d'une tâche personnelle ou d'une sous-tâche, et l'état de travail que la home affiche. */
export async function writeTaskStatus(client: Client, userId: string, entityType: WorkEntityType, id: string, status: TaskStatus): Promise<WriteOutcome> {
  const outcome = writeOutcome(entityType === "personal_task"
    ? await client.from("personal_tasks").update({ status }).eq("id", id).select("id")
    : await client.from("quest_subtasks").update({ status }).eq("id", id).select("id"));
  if (outcome.status !== "ok") return outcome;
  // La home lit l'état de travail avant le statut : sans lui, elle montrerait encore l'ancien.
  const { error } = await client.from("user_work_items").upsert(
    { user_id: userId, entity_type: entityType, entity_id: id, work_state: status },
    { onConflict: "user_id,entity_type,entity_id" },
  );
  if (error) console.error("[writeTaskStatus] user_work_items", error);
  return outcome;
}

export type ContributionResult =
  | { status: "written"; id: string }
  | { status: "exists" | "not_done" | "paid_response" }
  | { status: "error"; message: string };

/**
 * Vrai quand la sous-tâche est née d'une réponse à un besoin payée en crédits : elle n'est pas une contribution (PA,
 * 2026-12-29 ; la base l'écarte aussi, 20270119700000). Faux si la fonction manque encore : la base décide alors.
 */
export async function subtaskPaidInCredits(client: Client, subtaskId: string): Promise<boolean> {
  const { data, error } = await (client as any).rpc("subtask_paid_in_credits", { p_subtask_id: subtaskId });
  return !error && data === true;
}

/**
 * La contribution de la personne pour une sous-tâche faite, si elle ne l'a pas déjà : relue en base (statut DONE,
 * poids, guilde de la quête), jamais prise de l'écran. Aucune transaction ni aucun $CTG : la base émet ce qui doit
 * l'être à partir de la contribution enregistrée.
 */
export async function logSubtaskContribution(client: Client, subtaskId: string, userId: string): Promise<ContributionResult> {
  const { data: subtask } = await client
    .from("quest_subtasks")
    .select("id, title, quest_id, contribution_weight, status")
    .eq("id", subtaskId)
    .maybeSingle();
  const st = subtask as unknown as (SubtaskForContribution & { status: string | null }) | null;
  if (st?.status !== "DONE") return { status: "not_done" };
  const { data: existing } = await client
    .from("contribution_logs")
    .select("id")
    .eq("user_id", userId)
    .eq("subtask_id", st.id)
    .limit(1);
  if ((existing as unknown[] | null)?.length) return { status: "exists" };
  if (await subtaskPaidInCredits(client, st.id)) return { status: "paid_response" };
  const { data: quest } = await client.from("quests").select("guild_id").eq("id", st.quest_id).maybeSingle();
  const { data: log, error } = await client
    .from("contribution_logs")
    .insert(subtaskContributionRow(st, userId, quest?.guild_id ?? null))
    .select("id")
    .maybeSingle();
  if (error) return { status: "error", message: error.message };
  return log ? { status: "written", id: (log as unknown as { id: string }).id } : { status: "error", message: "" };
}

/** Annule la contribution qu'une coche vient d'écrire (bouton « Annuler ») ; faux si la base l'a gardée. */
export async function removeSubtaskContribution(client: Client, contributionId: string, userId: string): Promise<boolean> {
  const res = await client
    .from("contribution_logs")
    .delete()
    .eq("id", contributionId)
    .eq("user_id", userId)
    .select("id");
  return writeOutcome(res).status === "ok";
}
