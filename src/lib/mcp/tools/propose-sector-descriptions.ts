import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";

const SITE = "https://changethegame.xyz";

export default defineTool({
  name: "propose_sector_descriptions",
  title: "Propose what I offer in each of my skill sectors",
  description:
    "After reading `list_my_skills`, propose for some of the user's sectors one sentence saying what they concretely offer there (for example « Je diagnostique un territoire, construis sa stratégie et ses récits, et j'engage les entreprises »), in French and English, at most 400 characters each, written from what you know of their work and their skills in that sector. Give the sector_id from `list_my_skills`. The sentence arrives « to confirm » on their profile and replaces only another proposal, never a sentence they wrote or confirmed. Ask the user before sending, and tell them where to confirm (confirm_url).",
  inputSchema: {
    sectors: z.array(z.object({
      sector_id: z.string().uuid(),
      description_fr: z.string().trim().min(2).max(400),
      description_en: z.string().trim().min(2).max(400).optional(),
    })).min(1).max(15),
  },
  annotations: { readOnlyHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ sectors }, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const client = supabaseForToken(ctx.getToken() ?? "");
    const proposed = [];
    const skipped = [];
    for (const s of sectors) {
      const { data, error } = await client.rpc("propose_sector_note", {
        p_topic_id: s.sector_id, p_description_fr: s.description_fr, p_description_en: s.description_en ?? null,
      });
      if (error) { skipped.push({ sector_id: s.sector_id, reason: error.message }); continue; }
      const r = Object(data ?? {});
      if (r.skipped) skipped.push({ sector_id: s.sector_id, reason: "the user already wrote or confirmed this sector's sentence" });
      else proposed.push({ sector_id: s.sector_id });
    }
    const payload = {
      proposed,
      skipped,
      confirm_url: `${SITE}/users/${userId}?tab=services`,
      next_step: "Tell the user which sentences wait for their confirmation on their profile (confirm_url) and why some were left out.",
    };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: { ...payload } };
  },
});
