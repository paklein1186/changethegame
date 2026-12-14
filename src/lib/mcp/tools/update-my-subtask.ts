import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { subtaskEdit } from "../myWork";
import { loadMySubtask, refusedByRights, workUrl } from "../mySubtask";

export default defineTool({
  name: "update_my_subtask",
  title: "Update a quest subtask assigned to me",
  description:
    "Change a quest subtask assigned to the signed-in user (from `list_my_tasks`, assigned_quest_subtasks): its title, description, due date, or its progress (TODO or IN_PROGRESS). To mark it done use `complete_my_subtask`, to give it up `leave_my_subtask`. The platform refuses when the quest is closed or read-only for the user; tell the user what changed.",
  inputSchema: {
    subtask_id: z.string().uuid().describe("The subtask id, from list_my_tasks."),
    title: z.string().min(2).max(300).optional().describe("New title."),
    description: z.string().max(5000).nullable().optional().describe("New description; null or an empty string clears it."),
    due_date: z.string().nullable().optional().describe("New due date in YYYY-MM-DD format; null clears it."),
    status: z.enum(["TODO", "IN_PROGRESS"]).optional().describe("New progress. Done is complete_my_subtask."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ subtask_id, title, description, due_date, status }, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const { patch, rejected } = subtaskEdit({ title, description, due_date, status });
    if (rejected.length) return { content: [{ type: "text", text: `Nothing was changed:\n- ${rejected.join("\n- ")}` }], isError: true };
    if (!Object.keys(patch).length) return { content: [{ type: "text", text: "Nothing to change." }], isError: true };

    const client = supabaseForToken(ctx.getToken() ?? "");
    const { subtask, problem } = await loadMySubtask(client, subtask_id, userId);
    if (!subtask) return { content: [{ type: "text", text: problem }], isError: true };
    const questId = String(subtask.quest_id);
    if (patch.status && String(subtask.status ?? "").toUpperCase() === "DONE") {
      return { content: [{ type: "text", text: `Nothing was changed: this subtask is already done; its quest's leads reopen it from ${workUrl(questId)}` }], isError: true };
    }

    const { data, error } = await client.from("quest_subtasks").update(patch).eq("id", subtask_id)
      .select("id, quest_id, title, description, status, due_date");
    if (error) return { content: [{ type: "text", text: `Nothing was changed: ${error.message}` }], isError: true };
    if (!data || data.length === 0) return { content: [{ type: "text", text: refusedByRights(questId) }], isError: true };
    // Le tableau de la home lit l'avancement dans user_work_items avant celui de la tâche : on les garde d'accord.
    if (patch.status) {
      await client.from("user_work_items").upsert(
        { user_id: userId, entity_type: "quest_subtask", entity_id: subtask_id, work_state: patch.status },
        { onConflict: "user_id,entity_type,entity_id" },
      );
    }
    const payload = { updated: data[0], changed: Object.keys(patch), url: workUrl(questId) };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: { ...payload } };
  },
});
