import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { PAGES } from "../links";


/** Enregistrer le choix de la personne : un ou deux cas d'usage (lot B). Seulement sur sa réponse explicite. */
export default defineTool({
  name: "confirm_use_case",
  title: "Record the use cases the user confirmed",
  description:
    "Record the one or two use cases the user explicitly said fit them (an empty list removes their confirmation). Call it only after asking the user, never on your own inference. Signals behind confirmed cases are kept; the others are erased after their 90 days. Codes: porteur_projet (project initiator), entrepreneur, organisation, financeur (funder, foundation), investisseur (impact investor), reseau (network, community), lieu (place, third place), territoire (territory manager, local authority), contributeur (contributor, freelancer, expert), formateur (researcher, trainer), creatif (creative, artist), steward (thematic steward, shareholder).",
  inputSchema: {
    use_cases: z
      .array(
        z.enum([
          "porteur_projet", "entrepreneur", "organisation", "financeur", "investisseur", "reseau",
          "lieu", "territoire", "contributeur", "formateur", "creatif", "steward",
        ]),
      ).max(2).describe("One or two use case codes the user confirmed; empty to remove."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ use_cases }, ctx) => {
    if (!ctx.getUserId()) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const { data, error } = await supabaseForToken(ctx.getToken() ?? "").rpc("confirm_use_cases", { p_codes: use_cases });
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    // slice.call: same list, typed loosely enough for the SDK 3 JSON result type
    // (annotations are erased in the generated function, so a cast would not do).
    const payload = {
      confirmed: Array.prototype.slice.call(Array.from(Object(data ?? []))),
      next_steps: [`what_awaits_me shows the first steps that fit; the user can change this at ${PAGES.visibility}.`],
    };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: { ...payload } };
  },
});
