import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { needsFound } from "../needs";

export default defineTool({
  name: "find_needs",
  title: "Find open needs of quests",
  description:
    "Search the open needs of changethegame's quests that the signed-in user can see (the same list as Explore › Needs): what each quest is looking for, in which guild and territories, and whether one of the user's confirmed skills (or their guild's) comes close (`matches_skill`: a lead to check, never a fact). Needs of the user's own quests and needs they already answered are flagged. Read-only. To offer help on one, use `propose_need_help` once the user agrees on the text.",
  inputSchema: {
    query: z.string().trim().max(120).optional().describe("Words to look for in the need, e.g. comptabilité, maraîchage."),
    only_my_skills: z.boolean().optional().describe("Only needs close to the user's skills or their guilds' skills."),
    limit: z.number().int().min(1).max(30).optional().describe("How many needs, 10 by default."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ query, only_my_skills, limit }, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const client = supabaseForToken(ctx.getToken() ?? "");
    const { data, error } = await client.rpc("explore_needs", {
      p_scope: only_my_skills ? "me_and_guilds" : "all", p_territory_id: null, p_category: null,
      p_query: query || null, p_limit: limit ?? 10, p_offset: 0,
    });
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    const needs = needsFound(data);
    const filtered = only_my_skills ? needs.filter((n) => n.matches_skill) : needs;
    if (!filtered.length) {
      return { content: [{ type: "text", text: only_my_skills
        ? "No open need comes close to the user's confirmed skills right now. Confirming more skills (list_my_skills) widens the matching."
        : "No open need matches this search." }] };
    }
    const payload = { needs: filtered };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: { ...payload } };
  },
});
