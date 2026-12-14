import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { entityPath, pickPatch } from "../entityProfiles";

// Les fiches qu'on peut suggérer de modifier, et leur type dans la base (entity_edit_suggestions.entity_type).
const DB_TYPES = { organisation: "COMPANY", guild: "GUILD", quest: "QUEST" };

/**
 * Suggérer une modification aux responsables d'une fiche que la personne ne gère pas (demande de PA, 2026-12-14) :
 * update_entity échouait sans recours (un assistant voulait compléter la page d'un département). Mêmes champs et
 * mêmes refus que update_entity (pickPatch) ; la base revérifie tout, plafonne (5 en attente par fiche, 20 par jour)
 * et prévient les responsables, qui acceptent ou refusent sur la fiche ou depuis « À traiter ».
 */
export default defineTool({
  name: "suggest_entity_edit",
  title: "Suggest a change to a page the user does not manage",
  description:
    "Send a suggested change of the public profile of an organisation, guild or quest the user does not administer to the people who manage it (when update_entity says the user's rights do not allow the edit). Same fields and rules as update_entity: public profile fields only (see `editable_fields` from get_entity), never placeholder text or generated images; topics and territories cannot be suggested. Nothing changes until one of the page's admins accepts it; the change is then written with that admin's rights, and the user is notified of the decision. Ask the user before sending, and include a short reason (what the change brings, where the information comes from).",
  inputSchema: {
    type: z.enum(["organisation", "guild", "quest"]).describe("Kind of entity."),
    id: z.string().uuid().describe("Entity id (from get_entity, find_existing or search)."),
    changes: z
      .record(z.string(), z.string().nullable())
      .describe("Fields to change, e.g. {\"description\": \"…\", \"website_url\": \"https://…\"}. An empty string or null empties the field."),
    reason: z.string().trim().max(1000).optional().describe("Why this change, and its source, shown to the page's admins."),
    assistant: z.string().trim().max(80).optional().describe("Your name, e.g. Claude, shown to the admins."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  handler: async ({ type, id, changes, reason, assistant }, ctx) => {
    if (!ctx.getUserId()) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const { patch, rejected } = pickPatch(type, changes ?? {});
    if (rejected.length) return { content: [{ type: "text", text: `Nothing was suggested:\n- ${rejected.join("\n- ")}` }], isError: true };
    if (!Object.keys(patch).length) return { content: [{ type: "text", text: "Nothing to suggest." }], isError: true };

    const supabase = supabaseForToken(ctx.getToken() ?? "");
    const { data: suggestionId, error } = await supabase.rpc("suggest_entity_edit", {
      p_entity_type: String(Object(DB_TYPES)[type]), p_entity_id: id, p_changes: patch, p_reason: reason ?? null, p_assistant: assistant ?? null,
    });
    if (error) return { content: [{ type: "text", text: `Nothing was suggested: ${error.message}` }], isError: true };
    const payload = {
      suggested: true,
      suggestion_id: String(suggestionId),
      status: "pending",
      fields: Object.keys(patch),
      url: entityPath(type, Object({ id })),
      next: "The page's admins are notified; they accept or decline on the page or from their « À traiter » list. The user is notified of the decision. Nothing has changed on the page yet.",
    };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: { ...payload } };
  },
});
