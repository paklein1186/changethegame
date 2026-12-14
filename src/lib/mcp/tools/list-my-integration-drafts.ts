import { defineTool } from "@lovable.dev/mcp-js";
import { supabaseForToken } from "../supabase";
import { draftList } from "../myWork";

const SITE = "https://changethegame.xyz";
// Le nom de l'organisation seul, lu par la base : le reste du dossier (extraits de documents internes) ne sort pas.
const COLUMNS = "id, organisation:payload->organisation->>nom, updated_at, held_at, expires_at";

export default defineTool({
  name: "list_my_integration_drafts",
  title: "List my pending integration drafts",
  description:
    "List the integration drafts the signed-in user still has to review (prepared with `propose_integration`): for each, its id, the organisation's name, when it was last updated, whether the user put it on hold, when it expires (30 days) and its review_url (/integrer/<id>), where the user validates it. Nothing else of a draft is returned: drafts hold extracts of internal documents. Validated drafts are gone from this list.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_args, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const client = supabaseForToken(ctx.getToken() ?? "");
    const { data, error } = await client.from("integration_drafts").select(String(COLUMNS))
      .eq("user_id", userId).order("updated_at", { ascending: false }).limit(50);
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    const drafts = draftList(data);
    const payload = {
      drafts,
      integrate_url: `${SITE}/integrer`,
      next_step: drafts.length
        ? "Give the user the review_url of the draft they want to finish; they validate it there before anything is created."
        : "The user has no draft waiting.",
    };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: { ...payload } };
  },
});
