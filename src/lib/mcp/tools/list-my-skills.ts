import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { skillsBySector } from "../skills";

const SITE = "https://changethegame.xyz";

export default defineTool({
  name: "list_my_skills",
  title: "List the skills on my profile, by sector",
  description:
    "Read the skills already on the signed-in user's profile before proposing new ones: they are grouped by sector, a theme shared across the site (Territorial Innovation, AI…), each sector with the user's own sentence about what they offer there (confirmed, or to confirm when you proposed it), then the skills without a sector. Each skill has its id, its French and English labels, its status, how many proofs it already has and whether a nuance waits for the user. Use it before `propose_my_skills` to recognise a skill they already have under another wording (send it as a proof or a nuance, never as a new skill), and to send `propose_sector_descriptions` with a sector_id. Sectors replace the former personal domains: never propose a domain.",
  inputSchema: {
    include_removed: z.boolean().default(false).describe("Also list skills the user removed, so you never propose them again."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ include_removed }, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const client = supabaseForToken(ctx.getToken() ?? "");
    // Les colonnes passent en chaîne simple : esbuild efface les annotations des paramètres (voir AGENTS.md).
    const FULL = "id, label, label_i18n, category, status, is_domain, sector_topic_id, sector_confirmed";
    const BASIC = "id, label, label_i18n, category, status";
    const res = await client.from("capabilities").select(FULL).eq("owner_type", "profile").eq("owner_id", userId).order("label");
    let data = Object(res.data ?? []);
    // Base pas encore migrée (secteurs absents) : les compétences seules.
    if (res.error?.code === "42703") {
      const basic = await client.from("capabilities").select(BASIC).eq("owner_type", "profile").eq("owner_id", userId).order("label");
      if (basic.error) return { content: [{ type: "text", text: basic.error.message }], isError: true };
      data = Object(basic.data ?? []);
    } else if (res.error) return { content: [{ type: "text", text: res.error.message }], isError: true };
    const rows = Array.from(Object(data ?? []), (r) => Object(r)).filter((r) => include_removed || r.status !== "dismissed");
    const sectorIds = [...new Set(rows.map((r) => r.sector_topic_id).filter(Boolean))];
    const topics = sectorIds.length ? (await client.from("topics").select("id, name").in("id", sectorIds)).data ?? [] : [];
    // Phrases par secteur : absentes tant que la migration n'est pas appliquée.
    const notes = (await client.from("capability_sector_notes").select("topic_id, description, description_i18n, status")
      .eq("owner_type", "profile").eq("owner_id", userId)).data ?? [];
    // Preuves et nuances (20270117120000) : absentes tant que la migration n'est pas appliquée.
    const findings = (await client.from("capability_findings").select("capability_id, kind").eq("owner_id", userId)).data ?? [];
    const payload = { ...skillsBySector(rows, topics, notes, findings), profile_url: `${SITE}/users/${userId}?tab=services` };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: { ...payload } };
  },
});
