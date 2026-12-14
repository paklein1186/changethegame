import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { skillGroupIds } from "../myWork";

const SITE = "https://changethegame.xyz";

export default defineTool({
  name: "remove_my_skill",
  title: "Remove one of my skills",
  description:
    "Remove a skill from the signed-in user's profile, exactly as « Retirer » on their profile: the skill (and its other-language twin) is set aside, not erased, so it is never proposed again, and the platform pauses its free skill service (never deletes it). Take skill_id from `list_my_skills`. Only do it when the user asks for this skill to go; tell them they can confirm it again from their profile.",
  inputSchema: {
    skill_id: z.string().uuid().describe("The skill id, from list_my_skills."),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ skill_id }, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const client = supabaseForToken(ctx.getToken() ?? "");
    const { data: mine, error: readError } = await client.from("capabilities")
      .select("id, label, label_i18n, status, is_domain").eq("owner_type", "profile").eq("owner_id", userId);
    if (readError) return { content: [{ type: "text", text: readError.message }], isError: true };
    const target = (mine ?? []).find((c) => String(c.id) === skill_id);
    if (!target) return { content: [{ type: "text", text: "This skill is not on the user's profile: read list_my_skills for its id." }], isError: true };
    const profileUrl = `${SITE}/users/${userId}?tab=services`;
    if (target.status === "dismissed") {
      const done = { skill_id, already_removed: true, profile_url: profileUrl };
      return { content: [{ type: "text", text: JSON.stringify(done, null, 2) }], structuredContent: { ...done } };
    }
    // Comme l'écran : le statut « dismissed » (jamais d'effacement), pour tout le groupe ; la base met le service en pause.
    const ids = skillGroupIds(target, mine);
    const { data, error } = await client.from("capabilities").update({ status: "dismissed" }).in("id", ids).select("id, status");
    if (error) return { content: [{ type: "text", text: `Nothing was changed: ${error.message}` }], isError: true };
    if (!data || data.length === 0) {
      return { content: [{ type: "text", text: "Nothing was changed: changethegame refused to edit this skill with the user's rights." }], isError: true };
    }
    const payload = {
      skill_id,
      label: String(target.label),
      removed_ids: data.map((r) => String(r.id)),
      profile_url: profileUrl,
      next_step: "Tell the user the skill left their profile and its service is paused; they can confirm it again from their profile (profile_url).",
    };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: { ...payload } };
  },
});
