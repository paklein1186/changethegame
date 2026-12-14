/**
 * Lire une sous-tâche que la personne porte avant d'y écrire, avec ses droits : la tâche doit lui être assignée, et la
 * quête accepter ses écritures (quest_accepts_writes : quête ouverte, cadre accepté, édition laissée ; AGENTS.md
 * « Quest classes and register »). La base refuserait de toute façon ; on le dit avant, en clair.
 *
 * esbuild efface les annotations au regroupement : chaque paramètre a une valeur par défaut.
 */
import { supabaseForToken } from "./supabase";
import { isAssignee } from "./myWork";

const SITE = "https://changethegame.xyz";
const COLUMNS = "id, quest_id, title, description, status, due_date, assignee_user_id, assignee_user_ids, contribution_weight";

export const workUrl = (questId = "") => `${SITE}/quests/${questId}?tab=work`;

export async function loadMySubtask(client = supabaseForToken(), subtaskId = "", userId = "") {
  const { data, error } = await client.from("quest_subtasks").select(COLUMNS).eq("id", subtaskId).maybeSingle();
  if (error) return { subtask: null, problem: error.message };
  const subtask = Object(data ?? null);
  if (!data) return { subtask: null, problem: "Subtask not found or not visible to this user: read list_my_tasks for its id." };
  if (!isAssignee(subtask, userId)) {
    return { subtask: null, problem: `This subtask is not assigned to the user: only its assignees change it here. Its quest: ${workUrl(String(subtask.quest_id))}` };
  }
  const { data: open, error: rpcError } = await client.rpc("quest_accepts_writes", { _quest_id: subtask.quest_id, _user_id: userId });
  if (!rpcError && open === false) {
    return { subtask: null, problem: `Nothing was changed: this quest is closed, or read-only for the user until they accept its current cadre (or a lead gives back editing). ${workUrl(String(subtask.quest_id))}` };
  }
  return { subtask, problem: "" };
}

/** Ce qu'on dit quand la base n'a modifié aucune ligne. */
export const refusedByRights = (questId = "") =>
  `Nothing was changed: changethegame refused it with the user's rights (on a subtask, its main assignee, the quest's creator and its guild's admins can edit it). The quest's leads can do it from ${workUrl(questId)}`;
