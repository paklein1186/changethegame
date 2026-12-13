import { defineTool } from "@lovable.dev/mcp-js";
import { supabaseForToken } from "../supabase";
import { integrationSchema } from "../../integration/format";

const SITE = "https://changethegame.xyz";

export default defineTool({
  name: "propose_integration",
  title: "Propose a network integration",
  description:
    "Save an integration dossier (format ctg-integration/0.1, see describe_integration_format) as a draft that only the signed-in person can read, for 30 days. Nothing is created on changethegame until they review and validate it: give them the returned review link. Sending a new dossier for the same organisation replaces the previous draft.",
  inputSchema: {
    dossier: integrationSchema.describe("The dossier, as described by describe_integration_format."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ dossier }, ctx) => {
    if (!ctx.getUserId()) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const { data: id, error } = await supabaseForToken(ctx.getToken() ?? "")
      .rpc("save_integration_draft", { p_payload: dossier, p_assistant: dossier.prepare_par?.assistant ?? null });
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    const url = `${SITE}/integrer/${id}`;
    const quests = dossier.quetes?.length ?? 0;
    const needs = (dossier.quetes ?? []).reduce((n: number, q: any) => n + (q.besoins?.length ?? 0), 0);
    // Une quête sans objectif arrive décochée sur la page de revue : le dire pour que l'assistant la précise.
    const rows = Array.from(Object(dossier.quetes ?? []), (q) => Object(q));
    const vague = rows.filter((q) => (q.forme ?? "quete") === "quete" && !String(q.objectif ?? "").trim()).map((q) => String(q.titre));
    const actors = Array.from(Object(dossier.acteurs ?? []), (a) => Object(a)).length;
    const warning = vague.length
      ? ` ${vague.length} quest(s) have no objectif and arrive unticked: ${vague.join("; ")}. A quest is a precise mission (what will be done or obtained); give each an objectif and send the dossier again, or mark a place or an ongoing activity as forme lieu or collectif.`
      : "";
    return {
      content: [{
        type: "text",
        text: `Draft saved: ${dossier.organisation.nom}, ${quests} project(s), ${needs} need(s), ${actors} outside actor(s).${warning} Nothing is created yet. Give the person this link to review and validate it: ${url} . Once validated, the page offers to prepare a watch: then call get_watch and offer to install it as a scheduled task in your client (or set_watch to adjust it).`,
      }],
      structuredContent: { draft_id: id, review_url: url, quests, needs, actors, quests_without_objective: vague },
    };
  },
});
