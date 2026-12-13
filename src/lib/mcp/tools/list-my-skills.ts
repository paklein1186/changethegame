import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { skillsWithDomains } from "../skills";

const SITE = "https://changethegame.xyz";

export default defineTool({
  name: "list_my_skills",
  title: "List the skills on my profile, by domain",
  description:
    "Read the skills already on the signed-in user's profile before proposing new ones or domains: confirmed skills, skills waiting for their confirmation, and the domains that group close skills (a domain keeps each skill as a nuance and is what people book). Each skill has its id, its French and English labels, its status and its domain. Use it to avoid proposing a skill they already have, to spot close skills worth grouping, and to send `propose_skill_domains` with these ids.",
  inputSchema: {
    include_removed: z.boolean().default(false).describe("Also list skills the user removed, so you never propose them again."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ include_removed }, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const client = supabaseForToken(ctx.getToken() ?? "");
    // Les colonnes passent en chaîne simple : esbuild efface les annotations des paramètres (voir AGENTS.md).
    const FULL = "id, label, label_i18n, category, status, is_domain, domain_id, proposed_members";
    const BASIC = "id, label, label_i18n, category, status";
    const res = await client.from("capabilities").select(FULL).eq("owner_type", "profile").eq("owner_id", userId).order("label");
    let data = Object(res.data ?? []);
    // Base pas encore migrée (domaines absents) : les compétences seules.
    if (res.error?.code === "42703") {
      const basic = await client.from("capabilities").select(BASIC).eq("owner_type", "profile").eq("owner_id", userId).order("label");
      if (basic.error) return { content: [{ type: "text", text: basic.error.message }], isError: true };
      data = Object(basic.data ?? []);
    } else if (res.error) return { content: [{ type: "text", text: res.error.message }], isError: true };
    const rows = Array.from(Object(data ?? []), (r) => Object(r)).filter((r) => include_removed || r.status !== "dismissed");
    const payload = { ...skillsWithDomains(rows), profile_url: `${SITE}/users/${userId}` };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: { ...payload } };
  },
});
