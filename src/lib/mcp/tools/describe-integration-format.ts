import { defineTool } from "@lovable.dev/mcp-js";
import { supabaseForToken } from "../supabase";
import { PAGES } from "../links";
import { INTEGRATION_EXAMPLE, INTEGRATION_FORMAT, INTEGRATION_GUIDE } from "../../integration/format";

export default defineTool({
  name: "describe_integration_format",
  title: "Describe the network integration dossier",
  description:
    "Explain how to bring the signed-in person's learning network or organisation onto changethegame: the dossier format, its rules, an example and the catalogue of themes to categorise the organisation and its projects. Call this before preparing a dossier for find_existing and propose_integration.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_args, ctx) => {
    if (!ctx.getUserId()) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    // Le catalogue des thèmes vit dans la base (topics) : l'assistant choisit parmi ces slugs, jamais en invente.
    const { data } = await supabaseForToken(ctx.getToken() ?? "")
      .from("topics").select("slug, name, universe_type").eq("is_deleted", false).order("universe_type").order("name");
    const themes = (data ?? []).map((row) => ({ slug: String(row.slug), name: String(row.name), universe: String(row.universe_type) }));
    const text = `${INTEGRATION_GUIDE}\n\nThemes (use the slug):\n${themes.map((th) => `- ${th.slug}: ${th.name}`).join("\n")}\n\nExample:\n${JSON.stringify(INTEGRATION_EXAMPLE, null, 2)}`;
    return {
      content: [{ type: "text", text }],
      structuredContent: {
        format: INTEGRATION_FORMAT, guide: INTEGRATION_GUIDE, themes, example: INTEGRATION_EXAMPLE,
        how_to_url: PAGES.integrate,
        next_steps: ["find_existing checks what is already on changethegame, then propose_integration saves the draft."],
      },
    };
  },
});
