import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { PAGES } from "../links";

/** Effacer des signaux transmis, ou tous (lot B). */
export default defineTool({
  name: "forget_signals",
  title: "Erase signals you shared",
  description:
    "Erase signals shared about the user: the ids given (from get_my_use_case), or all of them when all is true. Use it whenever the user asks you to forget something. Their confirmed use cases are kept; use confirm_use_case with an empty list to remove those.",
  inputSchema: {
    ids: z.array(z.string().uuid()).max(200).optional().describe("Signal ids to erase."),
    all: z.boolean().optional().describe("Erase every signal of the user."),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ ids, all }, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    if (!all && !(ids && ids.length)) return { content: [{ type: "text", text: "Give ids, or all: true." }], isError: true };
    let query = supabaseForToken(ctx.getToken() ?? "").from("profile_signals").delete().eq("user_id", userId);
    if (!all) query = query.in("id", ids ?? []);
    const { data, error } = await query.select("id");
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    const payload = { erased: Array.from(Object(data ?? [])).length, signals_settings_url: PAGES.visibility };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: { ...payload } };
  },
});
