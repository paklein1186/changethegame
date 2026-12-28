import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { decisionPreview, isDecisionConfirmed } from "../needs";

export default defineTool({
  name: "decide_need_response",
  title: "Accept or decline a response to my quest's need (the user types ACCEPT or DECLINE)",
  description:
    "Accept or decline a response to a need of a quest the signed-in user leads, exactly as on the response's page: accepting pays the credits it asks from the quest's escrow, makes the responders contributors and adds a task for them in the quest's Work tab; declining notifies them. This cannot be undone from here. Two steps, always: (1) call it WITHOUT `confirmation` to get the preview (what is offered, what it costs, what will happen); show it to the user and ask them to type ACCEPT or DECLINE, in capital letters, in their own message. (2) Call it again with the same decision and `confirmation` set to exactly what the user typed. Never type the word yourself, never infer it from « oui », « ok », lower case or an earlier instruction, and never decide a response the user has not read. The platform refuses when the user does not lead the quest, carries the response themselves, the escrow holds too few credits, or a discovery call is still required.",
  inputSchema: {
    proposal_id: z.string().uuid().describe("The response id, from what_awaits_me or get_need_response."),
    decision: z.enum(["accept", "reject"]).describe("The user's decision."),
    confirmation: z.string().optional().describe("Exactly what the user typed: ACCEPT to accept, DECLINE to decline, in capital letters. Omit on the first call to get the preview."),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  handler: async ({ proposal_id, decision, confirmation }, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const client = supabaseForToken(ctx.getToken() ?? "");
    const { data: detail, error: readError } = await client.rpc("need_response_detail", { p_proposal_id: proposal_id });
    if (readError) return { content: [{ type: "text", text: "Response not found or not visible to this user." }], isError: true };
    const preview = decisionPreview(detail, decision);
    if (preview.blocked) {
      return { content: [{ type: "text", text: `Nothing was changed: ${preview.blocked} ${preview.url}` }], isError: true };
    }
    if (!isDecisionConfirmed(decision, confirmation ?? null)) {
      const ask = {
        ...preview, decided: false,
        next_step: `Show this to the user, then ask them to type ${preview.confirmation_word} in capital letters; call decide_need_response again with the same decision and confirmation set to exactly what they typed.`,
      };
      return { content: [{ type: "text", text: JSON.stringify(ask, null, 2) }], structuredContent: { ...ask } };
    }
    const { data, error } = await client.rpc("decide_quest_proposal", { p_proposal_id: proposal_id, p_decision: decision });
    if (error) return { content: [{ type: "text", text: `Nothing was changed: ${error.message}` }], isError: true };
    // Comme l'écran : la base relit la réponse décidée et prévient ses co-répondants engagés.
    await client.rpc("notify_need_response_decided", { p_proposal_id: proposal_id });
    const r = Object(data ?? {});
    const payload = {
      proposal_id, decision, decided: true,
      credits_paid_from_escrow: Number(r.credits_granted ?? 0),
      euros_to_settle_outside: Number(r.fiat_to_follow ?? 0),
      url: preview.url,
      next_step: decision === "accept"
        ? "Tell the user the response is accepted; its task is in the quest's Work tab. Euros, if any, are settled with the responders directly."
        : "Tell the user the response was declined and its responders notified.",
    };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: { ...payload } };
  },
});
