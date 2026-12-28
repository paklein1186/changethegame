import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { needResponseUrl, proposalTerms } from "../needs";

export default defineTool({
  name: "propose_need_help",
  title: "Offer my help on a quest's need",
  description:
    "Send the signed-in user's response to an open need of a quest, exactly as « Proposer mon aide »: the quest's leads are notified and accept or decline it. This sends a message in the user's name: write the title and message with the user, show them the exact text and terms, and call it only once they agree to send it. Terms: free (default), credits (paid from the quest's escrow if accepted) or euros (settled between them, outside the platform); never set an amount the user did not give. Sending again on the same need updates the user's pending response instead of creating another. Inviting teammates to answer together stays on the response's page (url). Refused when the need is closed or not visible to the user.",
  inputSchema: {
    need_id: z.string().uuid().describe("The need id, from find_needs or get_quest."),
    title: z.string().trim().min(1).max(160).describe("What the user offers, in one line."),
    message: z.string().trim().max(2000).optional().describe("The message to the quest's leads, as agreed with the user."),
    terms: z.enum(["free", "credits", "euros"]).optional().describe("free by default."),
    amount: z.number().min(0).max(100000).optional().describe("Credits or euros asked, only as the user said."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  handler: async ({ need_id, title, message, terms, amount }, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const client = supabaseForToken(ctx.getToken() ?? "");
    const { data, error } = await client.rpc("propose_need_contribution", {
      p_need_id: need_id, p_title: title, p_description: message || null, ...proposalTerms(terms ?? "free", amount ?? 0),
    });
    if (error) return { content: [{ type: "text", text: `Nothing was sent: ${error.message}` }], isError: true };
    const r = Object(data ?? {});
    const payload = {
      proposal_id: r.proposal_id ?? null,
      updated_existing: r.updated === true,
      leads_notified: Number(r.notified ?? 0),
      relayed_to_platform: r.relayed_to_platform === true,
      url: r.proposal_id ? needResponseUrl(String(r.proposal_id)) : null,
      next_step: r.relayed_to_platform
        ? "Nobody can be reached on this quest: the platform relays the response. Tell the user."
        : "Tell the user their response was sent and they will be notified of the decision; teammates can be invited on its page (url).",
    };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: { ...payload } };
  },
});
