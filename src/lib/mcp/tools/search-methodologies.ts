import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { SITE } from "../links";
import { searchOrWithin } from "../../searchText";
import { METHODOLOGY_DEFINITION } from "../../methodologyDefinition";

export default defineTool({
  name: "search_methodologies",
  title: "Search methodologies",
  description:
    METHODOLOGY_DEFINITION + " Search changethegame methodologies (methods for facing climate crises, shared under an open licence, each with its stewards and practitioners) by keyword across name, summary and description, optionally filtered by hazard (inondation, secheresse, canicule, feux, tempetes, submersion, erosion, biodiversite, eau, alimentation, energie, sante) scale (individu, collectif, quartier_commune, territoire, region_plus), relationship to climate (approach: comprendre, attenuer, adapter, emotions, decider) or conditions of use (usage: libre, licence, commercial, lieu). Keywords match both languages of each methodology (French and English); pass `language` to get titles and summaries in the user's language when a translation exists (otherwise the original language), each result saying which language its text is in. Each result has its page url; `declare_my_practice` records that the user practises one.",
  inputSchema: {
    query: z.string().trim().min(1).optional().describe("Keyword to look for in names, summaries and descriptions. Omit to list the most recent."),
    hazard: z.string().trim().min(1).max(40).optional().describe("Hazard code, e.g. inondation or secheresse."),
    scale: z.string().trim().min(1).max(40).optional().describe("Scale code, e.g. collectif or territoire."),
    approach: z.string().trim().min(1).max(40).optional().describe("Relationship to climate, e.g. adapter or attenuer."),
    usage: z.string().trim().min(1).max(40).optional().describe("Conditions of use, e.g. libre for freely usable methods."),
    language: z.enum(["fr", "en"]).optional().describe("Language of the returned titles and summaries (the user's language). Omit for each methodology's original language."),
    limit: z.number().int().min(1).max(50).default(10).describe("Maximum number of methodologies to return."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ query, hazard, scale, approach, usage, language, limit }, ctx) => {
    if (!ctx.getUserId()) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const client = supabaseForToken(ctx.getToken() ?? "");
    let ids: string[] | null = null;
    for (const [kind, code] of [["hazard", hazard], ["scale", scale], ["approach", approach], ["usage", usage]]) {
      if (!code) continue;
      const { data: rows, error: facetError } = await client.from("methodology_facet_values")
        .select("methodology_id").eq("kind", String(kind)).eq("code", String(code)).limit(1000);
      if (facetError) return { content: [{ type: "text", text: facetError.message }], isError: true };
      const found = (rows ?? []).map((r) => String(r.methodology_id));
      ids = ids === null ? found : ids.filter((id) => found.includes(id));
    }
    // Plus de 100 identifiants ne tiennent pas dans l'adresse : la sélection se fait alors après la lecture.
    const manyIds = ids !== null && ids.length > 100;
    const keep = new Set(ids ?? []);
    let q = client.from("methodologies")
      .select("id, slug, title, summary, source_language, title_i18n, summary_i18n, translation_review, license, parent_id, updated_at, methodology_practitioners(status)")
      .eq("is_deleted", false)
      .order("updated_at", { ascending: false })
      .limit(manyIds ? 500 : (limit ?? 10));
    if (query) {
      // Par ordre d'importance : une longue recherche laisse de côté les descriptions traduites plutôt que d'échouer.
      q = q.or(searchOrWithin(["title", "title_i18n->>fr", "title_i18n->>en", "summary", "summary_i18n->>fr",
        "summary_i18n->>en", "description", "description_i18n->>fr", "description_i18n->>en"], query));
    }
    if (ids !== null && !manyIds) q = q.in("id", ids.length > 0 ? ids : ["00000000-0000-0000-0000-000000000000"]);
    const { data: rows, error } = await q;
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    const data = manyIds ? (rows ?? []).filter((m) => keep.has(String(Object(m).id))).slice(0, limit ?? 10) : (rows ?? []);
    const methodologies = Array.from(data, (m) => {
      const practitioners = Array.from(Object(m).methodology_practitioners ?? [], (p) => String(Object(p).status ?? ""));
      // Même repli que src/lib/methodologyText.ts (écrit ici : le connecteur généré perd les annotations des
      // fonctions partagées) : la langue demandée, puis la langue d'origine, puis l'autre.
      const source = m.source_language === "en" ? "en" : "fr";
      const wanted = language ?? source;
      const order = Array.from(new Set([wanted, source, wanted === "fr" ? "en" : "fr"]));
      const titles = Object(m.title_i18n);
      const summaries = Object(m.summary_i18n);
      const review = Array.from(m.translation_review ?? [], (l) => String(l));
      const titleLang = order.find((l) => typeof titles[l] === "string" && titles[l].trim() !== "");
      const summaryLang = order.find((l) => typeof summaries[l] === "string" && summaries[l].trim() !== "");
      return {
        id: String(m.id),
        title: titleLang ? String(titles[titleLang]).trim() : String(m.title ?? ""),
        summary: summaryLang ? String(summaries[summaryLang]).trim() : (m.summary ?? null),
        language: titleLang ?? source,
        original_language: source,
        available_languages: Object.keys(titles).filter((l) => l === "fr" || l === "en"),
        translation_to_review: [titleLang, summaryLang].some((l) => !!l && review.includes(l)),
        license: String(m.license ?? ""),
        is_variant: m.parent_id !== null,
        practitioners: practitioners.length,
        recognised_practitioners: practitioners.filter((s) => s === "recognised").length,
        url: `${SITE}/methodologies/${String(m.slug ?? "")}`,
      };
    });
    const payload = {
      count: methodologies.length,
      methodologies,
      next_steps: [`declare_my_practice records that the user practises one of them. All methodologies: ${SITE}/methodologies.`],
    };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: { ...payload } };
  },
});
