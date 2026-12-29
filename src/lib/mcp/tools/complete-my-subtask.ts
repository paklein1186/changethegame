import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { contributionRow, isDone } from "../myWork";
import { loadMySubtask, refusedByRights, workUrl } from "../mySubtask";

export default defineTool({
  name: "complete_my_subtask",
  title: "Mark a quest subtask assigned to me as done",
  description:
    "Mark a quest subtask assigned to the signed-in user as done, exactly as ticking it on their home task board: the subtask becomes DONE and the user's usual contribution is recorded once (half a day weighted by the task), which the platform turns into $CTG by itself. Only do it when the user says the task is done. The platform refuses when the quest is closed or read-only for the user.",
  inputSchema: {
    subtask_id: z.string().uuid().describe("The subtask id, from list_my_tasks."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ subtask_id }, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const client = supabaseForToken(ctx.getToken() ?? "");
    const { subtask, problem } = await loadMySubtask(client, subtask_id, userId);
    if (!subtask) return { content: [{ type: "text", text: problem }], isError: true };
    const questId = String(subtask.quest_id);
    if (isDone(subtask)) {
      const already = { subtask_id, already_done: true, url: workUrl(questId) };
      return { content: [{ type: "text", text: JSON.stringify(already, null, 2) }], structuredContent: { ...already } };
    }

    const { data, error } = await client.from("quest_subtasks").update({ status: "DONE" }).eq("id", subtask_id).select("id, status");
    if (error) return { content: [{ type: "text", text: `Nothing was changed: ${error.message}` }], isError: true };
    if (!data || data.length === 0) return { content: [{ type: "text", text: refusedByRights(questId) }], isError: true };
    await client.from("user_work_items").upsert(
      { user_id: userId, entity_type: "quest_subtask", entity_id: subtask_id, work_state: "DONE" },
      { onConflict: "user_id,entity_type,entity_id" },
    );

    // La contribution, comme le tableau de la home : une par personne et par sous-tâche, jamais de transaction écrite
    // ici (la base crédite les $CTG d'une contribution enregistrée).
    // Une tâche née d'une réponse à un besoin payée en crédits n'est pas une contribution : les crédits l'ont payée
    // (PA, 2026-12-29 ; la base l'écarte aussi).
    let contribution = "already recorded";
    const paid = await client.rpc("subtask_paid_in_credits" as never, { p_subtask_id: subtask_id } as never);
    const paidInCredits = !paid.error && paid.data === true;
    const existing = paidInCredits ? [] : (await client.from("contribution_logs").select("id")
      .eq("user_id", userId).eq("subtask_id", subtask_id).limit(1)).data;
    if (paidInCredits) {
      contribution = "not recorded: this task answers a need paid in credits, so it is not counted as a contribution";
    } else if (!existing || existing.length === 0) {
      const { data: quest } = await client.from("quests").select("guild_id").eq("id", questId).maybeSingle();
      const { error: logError } = await client.from("contribution_logs").insert(contributionRow(subtask, userId, quest?.guild_id ?? null));
      contribution = logError ? `not recorded (${logError.message}): the user can log it from the quest's Work tab` : "recorded";
    }
    const payload = {
      subtask_id,
      title: String(subtask.title ?? ""),
      status: "DONE",
      contribution,
      url: workUrl(questId),
      next_step: "Tell the user the task is done and whether their contribution was recorded.",
    };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: { ...payload } };
  },
});
