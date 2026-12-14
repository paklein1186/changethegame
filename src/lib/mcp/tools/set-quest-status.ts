import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { questStatusPlan } from "../myWork";

const SITE = "https://changethegame.xyz";

export default defineTool({
  name: "set_quest_status",
  title: "Change the status of a quest I lead",
  description:
    "Change the status of a quest the signed-in user leads, as its settings do: DRAFT (hidden while it is prepared), OPEN, OPEN_FOR_PROPOSALS or ACTIVE. Finishing (COMPLETED) is refused here: use the `close_quest` tool, which settles unfinished subtasks and completion rewards and needs the user to type CLOSE. Cancelling (CANCELLED) is refused with the settings_url, because it refunds funding; a closed quest is reopened from the settings too. The platform refuses when the user does not lead the quest. To change a quest's cover, use `update_entity` (type quest, field cover_image_url) with an https image address the user gave you.",
  inputSchema: {
    quest_id: z.string().uuid().describe("The quest id, from list_my_quests."),
    // Liste écrite ici : esbuild efface le `as const` de QUEST_STATUSES, et z.enum refuserait un tableau quelconque.
    status: z.enum(["DRAFT", "OPEN", "OPEN_FOR_PROPOSALS", "ACTIVE", "COMPLETED", "CANCELLED"]).describe("The new status."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ quest_id, status }, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const client = supabaseForToken(ctx.getToken() ?? "");
    const { data: quest, error: readError } = await client.from("quests")
      .select("id, title, status, closed_at, is_deleted").eq("id", quest_id).maybeSingle();
    if (readError) return { content: [{ type: "text", text: readError.message }], isError: true };
    if (!quest || quest.is_deleted) return { content: [{ type: "text", text: "Quest not found or not visible to this user." }], isError: true };

    const plan = questStatusPlan(quest, status);
    if (plan.refusal) return { content: [{ type: "text", text: `Nothing was changed: ${plan.refusal} ${plan.settings_url}` }], isError: true };
    const url = `${SITE}/quests/${quest_id}`;
    if (!plan.patch) {
      const same = { quest_id, status, unchanged: true, url };
      return { content: [{ type: "text", text: JSON.stringify(same, null, 2) }], structuredContent: { ...same } };
    }
    const { data, error } = await client.from("quests").update(plan.patch).eq("id", quest_id).select("id, status");
    if (error) return { content: [{ type: "text", text: `Nothing was changed: ${error.message}` }], isError: true };
    // La base n'écrit rien, sans erreur, quand les droits manquent : seuls les responsables de la quête la règlent.
    if (!data || data.length === 0) {
      return { content: [{ type: "text", text: "Nothing was changed: only the quest's leads can change its status, and this user is not one of them." }], isError: true };
    }
    const payload = { quest_id, title: String(quest.title ?? ""), previous_status: String(quest.status ?? ""), status, url, settings_url: plan.settings_url };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: { ...payload } };
  },
});
