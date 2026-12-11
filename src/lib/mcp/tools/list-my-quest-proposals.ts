import { defineTool } from "@lovable.dev/mcp-js";
import { supabaseForToken } from "../supabase";
import { SITE } from "../entityProfiles";

export default defineTool({
  name: "list_my_quest_proposals",
  title: "List my quest proposals",
  description:
    "List the quests the user proposed to guilds, with where each stands: pending (the coordination has not decided), accepted (with the created quest), declined (with the coordination's message, if any) or withdrawn.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_args, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const { data, error } = await supabaseForToken(ctx.getToken() ?? "")
      .from("guild_quest_proposals")
      .select("id, title, status, created_at, decided_at, decision_note, quest_id, guilds(id, name)")
      .eq("proposed_by", userId)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    const proposals = Array.from(Object(data ?? []), (row) => Object(row)).map((p) => ({
      id: p.id, title: p.title, status: p.status, proposed_at: p.created_at, decided_at: p.decided_at,
      message: p.decision_note, guild: Object(p.guilds).name ?? null,
      quest_url: p.quest_id ? `${SITE}/quests/${p.quest_id}` : null,
    }));
    const payload = { proposals };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: { ...payload } };
  },
});
