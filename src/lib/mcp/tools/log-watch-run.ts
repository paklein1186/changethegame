import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { PAGES } from "../links";

export default defineTool({
  name: "log_watch_run",
  title: "Record a watch run",
  description:
    "At the end of a watch run, record that it happened with a one or two sentence note (what was looked at, what was proposed). The next run reads this date from get_watch and looks only at what is newer.",
  inputSchema: {
    watch_id: z.string().uuid(),
    note: z.string().trim().max(1000).describe("What you looked at and what you proposed, without copying internal content."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  handler: async ({ watch_id, note }, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const { data, error } = await supabaseForToken(ctx.getToken() ?? "").from("assistant_watches")
      .update({ last_run_at: new Date().toISOString(), last_run_note: note || null })
      .eq("id", watch_id).eq("user_id", userId).select("id");
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    if (!(data ?? []).length) return { content: [{ type: "text", text: "Watch not found." }], isError: true };
    return { content: [{ type: "text", text: `Run recorded. The user reviews what was sent at ${PAGES.assistant}.` }], structuredContent: { watch_id, recorded: true, review_url: PAGES.assistant } };
  },
});
