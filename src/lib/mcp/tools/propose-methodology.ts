import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { SITE } from "../links";
import { resolveThemes } from "../../methodologyProposals";

export default defineTool({
  name: "propose_methodology",
  title: "Propose a new methodology (the user creates it in one click)",
  description:
    "Propose a new methodology to changethegame. A methodology is a reusable way of doing things that other people can apply on their own: a workshop format, a fresque, a serious game, a guide, a protocol, a facilitation method. It is not a project, a service offer, an organisation or a one-off training session: for those use propose_quest_items, the user's services or propose_integration. " +
    "Always call `search_methodologies` first, with a few keywords of the name and of what it does: never propose one that already exists under another wording. When it exists, do not duplicate it: offer `declare_my_practice` if the user practises it, propose a variant (variant_of = its id, published in the user's name or by a structure they administer) when the user's way of doing it differs (other audience, other format, other hazard), or point the user to its page to add documents or ask its stewards for changes. A methodology already on changethegame under the same name comes back in `already_exists` and is not proposed; send it again with really_different only if the user says it is another one. " +
    "Nothing is created by this tool: each methodology waits in « Mon espace › Mon assistant », where the user reads, corrects and creates it in one click with their own rights; they become its steward. Only propose with the user's agreement and only what the source or the user says: never filler text, never an invented licence. Its card is public under an open licence (CC BY-SA 4.0 by default): give the source's licence when it states one.",
  inputSchema: {
    methodologies: z.array(z.object({
      title: z.string().trim().min(2).max(200).describe("Its usual name, e.g. « Fresque du climat »."),
      summary: z.string().trim().max(600).optional().describe("One or two sentences: what it is and what it is for, in the user's language."),
      description: z.string().trim().max(20000).optional().describe("How it unfolds (steps, duration, roles, materials), who it is for, what is needed to facilitate it. From the source or the user only."),
      license: z.string().trim().min(2).max(80).optional().describe("The licence the source states (e.g. CC BY-SA 4.0, CC BY-NC-ND 4.0, proprietary). Leave out if unknown: CC BY-SA 4.0 is used."),
      themes: z.array(z.string().trim().min(1).max(80)).max(8).optional().describe("The site's themes (« maisons ») it belongs to, by name; unknown names come back in unknown_themes with the list of themes."),
      facets: z.array(z.object({
        kind: z.enum(["approach", "hazard", "scale", "duration", "usage"]),
        code: z.string().trim().min(1).max(40),
      })).max(30).optional().describe("approach (relationship to climate): comprendre, attenuer, adapter, emotions, decider. hazard: inondation, secheresse, canicule, feux, tempetes, submersion, erosion, biodiversite, eau, alimentation, energie, sante. scale: individu, collectif, quartier_commune, territoire, region_plus. duration: minutes, heures, journee, jours, semaines, mois. usage (conditions of use): libre, licence (licensed or certified facilitator), commercial, lieu (tied to a place)."),
      audiences: z.array(z.string().trim().min(1).max(60)).max(12).optional().describe("Who it is for, e.g. élus, habitants, agriculteurs."),
      language: z.enum(["fr", "en"]).optional().describe("The language its title, summary and description are written in (fr or en). Write them in the user's language; the card is published in that language and can be translated later."),
      publisher: z.object({
        type: z.enum(["GUILD", "COMPANY"]),
        id: z.string().uuid(),
      }).optional().describe("A guild or organisation the user administers (from list_my_entities) that publishes it. Leave out to publish in the user's own name. A variant may have one too."),
      variant_of: z.string().uuid().optional().describe("The id of an existing methodology (from search_methodologies) when this is the user's variant of it."),
      really_different: z.boolean().default(false).describe("The user says it differs from the methodology of the same name already on changethegame."),
      source: z.string().trim().max(500).optional().describe("Where it was found: page address, document name, or 'conversation'."),
      source_visibility: z.enum(["public", "interne"]).default("public").describe("interne for an e-mail, a drive, a chat or a private document."),
    })).min(1).max(10),
    origin: z.enum(["conversation", "veille"]).default("conversation").describe("veille when sent by a scheduled watch agent."),
    assistant: z.string().max(60).optional().describe("Your name, e.g. Claude."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ methodologies, origin, assistant }, ctx) => {
    if (!ctx.getUserId()) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const client = supabaseForToken(ctx.getToken() ?? "");
    // Les maisons du site (une quarantaine) : pour retrouver celles que l'assistant nomme.
    const { data: topicRows, error: topicError } = await client.from("topics").select("id, name, slug").eq("is_deleted", false).order("name");
    if (topicError) return { content: [{ type: "text", text: topicError.message }], isError: true };
    const topics = Array.from(topicRows ?? [], (r) => ({ id: String(r.id), name: String(r.name ?? ""), slug: String(r.slug ?? "") }));
    const unknownThemes = [""].slice(1);
    const items = methodologies.map((m) => {
      const themes = resolveThemes(m.themes ?? [], topics);
      unknownThemes.push(...themes.unknown);
      return {
        title: m.title, summary: m.summary, description: m.description, license: m.license,
        topic_ids: themes.ids, facets: m.facets ?? [], audiences: m.audiences ?? [],
        publisher_type: m.publisher?.type, publisher_id: m.publisher?.id,
        variant_of: m.variant_of, really_different: m.really_different === true, language: m.language,
        source: m.source, source_visibility: m.source_visibility ?? "public",
      };
    });
    // La base lit l'appelant elle-même (auth.uid()), vérifie la structure éditrice et écarte les doublons.
    const { data, error } = await client.rpc("propose_methodologies", { p_items: items, p_origin: origin ?? "conversation", p_assistant: assistant ?? null });
    if (error) return { content: [{ type: "text", text: `Nothing was proposed: ${error.message}` }], isError: true };
    const result = Object(data ?? {});
    const existing = Array.from(result.existing ?? [], (e) => {
      const row = Object(e);
      return { title: String(row.title ?? ""), methodology_id: String(row.methodology_id ?? ""), name: String(row.existing_title ?? ""), url: `${SITE}/methodologies/${String(row.slug ?? "")}` };
    });
    const payload = {
      waiting_for_the_user: result.saved ?? [],
      already_exists: existing,
      skipped: result.skipped ?? [],
      unknown_themes: [...new Set(unknownThemes)],
      themes: unknownThemes.length ? topics.map((t) => t.name) : undefined,
      review_url: `${SITE}/work?tab=assistant`,
      next_step: "Tell the user that each proposed methodology waits in « Mon assistant » (review_url), where they correct it and create it in one click. For each one already on changethegame, offer declare_my_practice, a variant (variant_of) or adding to it from its page, never a duplicate. Skipped reasons: publisher_forbidden (the user does not administer that structure), already_proposed, unknown_facet, unknown_topic, variant_parent_not_found, too_many_today (20 per day).",
    };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: { ...payload } };
  },
});
