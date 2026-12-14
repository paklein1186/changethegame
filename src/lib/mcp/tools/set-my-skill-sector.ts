import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { skillGroupIds } from "../myWork";

const SITE = "https://changethegame.xyz";

export default defineTool({
  name: "set_my_skill_sector",
  title: "Change the sector of one of my skills",
  description:
    "Move one of the signed-in user's skills to another sector (a site theme), exactly as their profile does: the skill and its other-language twin get that sector, marked as chosen by the user, so the engine no longer moves it. Take skill_id and sector_id from `list_my_skills` (sector_id must be an existing theme); send sector_id null to leave the skill without a sector. Only do it when the user asks or agrees; tell them what moved.",
  inputSchema: {
    skill_id: z.string().uuid().describe("The skill id, from list_my_skills."),
    sector_id: z.string().uuid().nullable().describe("The new sector (a theme id from list_my_skills), or null for no sector."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ skill_id, sector_id }, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const client = supabaseForToken(ctx.getToken() ?? "");
    const { data: mine, error: readError } = await client.from("capabilities")
      .select("id, label, label_i18n, status, is_domain").eq("owner_type", "profile").eq("owner_id", userId);
    if (readError) return { content: [{ type: "text", text: readError.message }], isError: true };
    const target = (mine ?? []).find((c) => String(c.id) === skill_id);
    if (!target) return { content: [{ type: "text", text: "This skill is not on the user's profile: read list_my_skills for its id." }], isError: true };
    let sectorName = "";
    if (sector_id) {
      const { data: topic, error } = await client.from("topics").select("id, name").eq("id", sector_id).eq("is_deleted", false).maybeSingle();
      if (error) return { content: [{ type: "text", text: error.message }], isError: true };
      if (!topic) {
        return { content: [{ type: "text", text: `Nothing was changed: ${sector_id} is not a theme of the site. Use a sector_id from list_my_skills.` }], isError: true };
      }
      sectorName = String(topic.name);
    }
    // Comme l'écran : le secteur choisi vaut pour tout le groupe (la même compétence dans les deux langues).
    const ids = skillGroupIds(target, mine);
    const { data, error } = await client.from("capabilities")
      .update({ sector_topic_id: sector_id, sector_confirmed: true }).in("id", ids).select("id");
    if (error) return { content: [{ type: "text", text: `Nothing was changed: ${error.message}` }], isError: true };
    // La base n'écrit rien, sans erreur, quand les droits manquent.
    if (!data || data.length === 0) {
      return { content: [{ type: "text", text: "Nothing was changed: changethegame refused to edit this skill with the user's rights." }], isError: true };
    }
    const payload = {
      skill_id,
      sector_id,
      sector: sectorName || null,
      changed_ids: data.map((r) => String(r.id)),
      profile_url: `${SITE}/users/${userId}?tab=services`,
      next_step: "Tell the user which sector the skill is now in; they can check it on their profile (profile_url).",
    };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: { ...payload } };
  },
});
