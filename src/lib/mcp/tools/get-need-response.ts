import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { needResponseSummary } from "../needs";

export default defineTool({
  name: "get_need_response",
  title: "Read a response to a quest's need",
  description:
    "Read one response to a quest's need that the signed-in user is part of (they sent it, were invited to it, or lead the quest): what is offered, what it asks (credits, euros), who answers, its status, and whether the user can decide it. Read-only. Responses waiting for the user's decision appear in what_awaits_me (« responses to a quest's needs »); deciding goes through `decide_need_response`.",
  inputSchema: {
    proposal_id: z.string().uuid().describe("The response id: the end of its /apports/… link."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ proposal_id }, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const client = supabaseForToken(ctx.getToken() ?? "");
    const { data, error } = await client.rpc("need_response_detail", { p_proposal_id: proposal_id });
    if (error) return { content: [{ type: "text", text: "Response not found or not visible to this user." }], isError: true };
    const payload = needResponseSummary(data);
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: { ...payload } };
  },
});
