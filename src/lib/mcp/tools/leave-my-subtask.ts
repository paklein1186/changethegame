import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { workUrl } from "../mySubtask";

export default defineTool({
  name: "leave_my_subtask",
  title: "Give up a quest subtask assigned to me",
  description:
    "Remove the signed-in user from the assignees of a quest subtask they no longer carry (the counterpart of taking an open task). Only the user themselves leaves: other assignees stay, the task stays in the quest for someone else to take, and nothing is recorded as a contribution. Refused when the task is already done or the quest is closed or read-only for the user. Ask the user before giving up a task, and suggest telling the quest's team.",
  inputSchema: {
    subtask_id: z.string().uuid().describe("The subtask id, from list_my_tasks."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ subtask_id }, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const client = supabaseForToken(ctx.getToken() ?? "");
    // leave_quest_task (20270117160000) vérifie tout : la tâche portée, pas faite, la quête ouverte en écriture.
    const { data, error } = await client.rpc("leave_quest_task", { p_subtask_id: subtask_id });
    if (error) {
      const missing = error.code === "PGRST202" || /leave_quest_task/.test(error.message ?? "");
      const text = missing
        ? "Giving up a task is not available yet on changethegame: the user can ask the quest's leads to unassign them from the quest's Work tab."
        : `Nothing was changed: ${error.message}`;
      return { content: [{ type: "text", text }], isError: true };
    }
    const r = Object(data ?? {});
    const payload = {
      subtask_id,
      left: true,
      remaining_assignees: Number(r.remaining_assignees ?? 0),
      url: workUrl(String(r.quest_id ?? "")),
      next_step: "Tell the user they are no longer on this task, and suggest a word to the quest's team (url).",
    };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: { ...payload } };
  },
});
