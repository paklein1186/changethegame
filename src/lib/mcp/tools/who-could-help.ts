import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { groupHelpers, SITE } from "../awaiting";

export default defineTool({
  name: "who_could_help",
  title: "Who could help on my quests",
  description:
    "People, guilds and organisations whose skills match the open needs of the quests the signed-in user leads, as changethegame's matching found them, grouped by quest and need, with why, a booking link when the helper offers a service, and whether the user already asked them. Read-only, and only for quests the user leads: the platform shows these matches to a quest's leads and to the helpers themselves. A skill that is not `confirmed_by_them` was only inferred by the engine: present it as a lead to check, never as a fact. To contact someone, send the user to `opportunities_url` (« Demander de l'aide ») or `book_url`; do not message helpers yourself. Leads the user dismissed are left out.",
  inputSchema: {
    quest_id: z.string().uuid().optional().describe("Only this quest; omit for all the quests the user leads."),
    need: z.string().max(120).optional().describe("Only needs whose label contains this text."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ quest_id, need }, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const client = supabaseForToken(ctx.getToken() ?? "");
    const [opps, me] = await Promise.all([
      client.rpc("get_opportunities", { p_scope: "me", p_guild_id: null, p_limit: 200 }),
      client.from("profiles").select("preferred_language").eq("user_id", userId).maybeSingle(),
    ]);
    if (opps.error) return { content: [{ type: "text", text: opps.error.message }], isError: true };
    const language = String(Object(me.data ?? {}).preferred_language ?? "fr");
    const quests = groupHelpers(opps.data, quest_id ?? "", need ?? "", language);
    if (!quests.length) {
      const hint = quest_id
        ? `No match for this quest. Either its needs have no match yet, or the user does not lead it (only its leads see who could help). Its needs: ${SITE}/quests/${quest_id}?tab=work`
        : "No match on the quests the user leads. Writing needs on a quest (its Work tab) lets the matching look for helpers.";
      return { content: [{ type: "text", text: hint }], structuredContent: { quests: [] } };
    }
    const payload = { quests };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: { ...payload } };
  },
});
