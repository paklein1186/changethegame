import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { SITE } from "../links";
import { searchOr } from "../../searchText";
import { METHODOLOGY_DEFINITION } from "../../methodologyDefinition";

export default defineTool({
  name: "search_methodologies",
  title: "Search methodologies",
  description:
    METHODOLOGY_DEFINITION + " Search changethegame methodologies (methods for facing climate crises, shared under an open licence, each with its stewards and practitioners) by keyword across name, summary and description, optionally filtered by hazard (inondation, secheresse, canicule, feux, tempetes, submersion, erosion, biodiversite, eau, alimentation, energie, sante) scale (individu, collectif, quartier_commune, territoire, region_plus), relationship to climate (approach: comprendre, attenuer, adapter, emotions, decider) or conditions of use (usage: libre, licence, commercial, lieu). Each result has its page url; `declare_my_practice` records that the user practises one.",
  inputSchema: {
    query: z.string().trim().min(1).optional().describe("Keyword to look for in names, summaries and descriptions. Omit to list the most recent."),
    hazard: z.string().trim().min(1).max(40).optional().describe("Hazard code, e.g. inondation or secheresse."),
    scale: z.string().trim().min(1).max(40).optional().describe("Scale code, e.g. collectif or territoire."),
    approach: z.string().trim().min(1).max(40).optional().describe("Relationship to climate, e.g. adapter or attenuer."),
    usage: z.string().trim().min(1).max(40).optional().describe("Conditions of use, e.g. libre for freely usable methods."),
    limit: z.number().int().min(1).max(50).default(10).describe("Maximum number of methodologies to return."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ query, hazard, scale, approach, usage, limit }, ctx) => {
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
    let q = client.from("methodologies")
      .select("id, slug, title, summary, license, parent_id, updated_at, methodology_practitioners(status)")
      .eq("is_deleted", false)
      .order("updated_at", { ascending: false })
      .limit(limit ?? 10);
    if (query) q = q.or(searchOr(["title", "summary", "description"], query));
    if (ids !== null) q = q.in("id", ids.length > 0 ? ids.slice(0, 500) : ["00000000-0000-0000-0000-000000000000"]);
    const { data, error } = await q;
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    const methodologies = Array.from(data ?? [], (m) => {
      const practitioners = Array.from(Object(m).methodology_practitioners ?? [], (p) => String(Object(p).status ?? ""));
      return {
        id: String(m.id),
        title: String(m.title ?? ""),
        summary: m.summary ?? null,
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
