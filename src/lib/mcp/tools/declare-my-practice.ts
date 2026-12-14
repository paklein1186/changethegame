import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { SITE } from "../links";

export default defineTool({
  name: "declare_my_practice",
  title: "Declare that I practise a methodology",
  description:
    "Record, exactly as « Je pratique cette méthodologie » on its page, that the signed-in user practises a methodology (take methodology_id from `search_methodologies`). It appears on the methodology's page and the user's profile as « pratique » (declared by the person); only a steward of the methodology can make it « reconnu·e », and its stewards are told. Calling it again only updates the note. It is never shown on the pages of the user's organisations unless the user turns that on from the methodology's page. Only do it when the user says they practise this methodology.",
  inputSchema: {
    methodology_id: z.string().uuid().describe("The methodology id, from search_methodologies."),
    note: z.string().trim().max(500).optional().describe("Optional short note in the user's words: how or how often they practise it."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ methodology_id, note }, ctx) => {
    if (!ctx.getUserId()) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const client = supabaseForToken(ctx.getToken() ?? "");
    const { data: methodology, error: readError } = await client.from("methodologies")
      .select("id, slug, title").eq("id", methodology_id).eq("is_deleted", false).maybeSingle();
    if (readError) return { content: [{ type: "text", text: readError.message }], isError: true };
    if (!methodology) return { content: [{ type: "text", text: "Methodology not found: read search_methodologies for its id." }], isError: true };
    // La base lit l'appelant elle-même (declare_practice) et prévient les gardien·nes à la première déclaration.
    const { error } = await client.rpc("declare_practice", { p_methodology_id: methodology_id, p_note: note ?? null });
    if (error) return { content: [{ type: "text", text: `Nothing was recorded: ${error.message}` }], isError: true };
    const url = `${SITE}/methodologies/${String(methodology.slug ?? "")}`;
    const payload = {
      methodology_id,
      title: String(methodology.title ?? ""),
      status: "declared",
      url,
      next_step: "Tell the user they now appear among its practitioners as « pratique »; a steward can recognise their practice, and they can choose on the page (url) to show it on their organisations' pages.",
    };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: { ...payload } };
  },
});
