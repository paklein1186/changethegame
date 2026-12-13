import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";

const SITE = "https://changethegame.xyz";

export default defineTool({
  name: "propose_skill_domains",
  title: "Propose domains that group close skills on my profile",
  description:
    "After reading `list_my_skills`, when several of the user's skills say close things (for example three wordings of territorial strategy), propose a domain that groups them instead of adding more skills or merging them: the profile then shows the domain with each skill as a nuance, and people book the domain. Name each domain in French and English (2 to 80 characters), give the ids of 2 to 12 of the user's own skills, and optionally one sentence in both languages. Domains arrive « to confirm » on the user's profile: nothing moves until they confirm. A domain with the same name as an existing one is left out. Ask the user before sending, and tell them where to confirm (confirm_url).",
  inputSchema: {
    domains: z.array(z.object({
      label_fr: z.string().trim().min(2).max(80),
      label_en: z.string().trim().min(2).max(80),
      skill_ids: z.array(z.string().uuid()).min(2).max(12).describe("Ids from list_my_skills; skills already in a domain move to this one once confirmed."),
      description_fr: z.string().trim().max(300).optional(),
      description_en: z.string().trim().max(300).optional(),
    })).min(1).max(10),
  },
  annotations: { readOnlyHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ domains }, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const client = supabaseForToken(ctx.getToken() ?? "");
    const proposed = [];
    const skipped = [];
    for (const d of domains) {
      const { data, error } = await client.rpc("propose_skill_domain", {
        p_label_fr: d.label_fr, p_label_en: d.label_en, p_member_ids: d.skill_ids,
        p_description_fr: d.description_fr ?? null, p_description_en: d.description_en ?? null,
      });
      if (error) { skipped.push({ label: d.label_fr, reason: error.message }); continue; }
      const r = Object(data ?? {});
      if (r.skipped) skipped.push({ label: d.label_fr, reason: "a domain with this name already exists", existing: r.existing });
      else proposed.push({ id: r.id, label: d.label_fr, skills: r.members });
    }
    const payload = {
      proposed,
      skipped,
      confirm_url: `${SITE}/users/${userId}`,
      next_step: "Tell the user which domains wait for their confirmation on their profile (confirm_url) and why some were left out.",
    };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: { ...payload } };
  },
});
