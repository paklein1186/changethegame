import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { splitProposed } from "../skills";

const SITE = "https://changethegame.xyz";

export default defineTool({
  name: "propose_my_skills",
  title: "Add to my skills: a proof, a nuance or a new skill",
  description:
    "Read `list_my_skills` first, every time: the user's skills grow with each proof, not with near-duplicates (PA's rule). For everything you found about what the user does (CV, LinkedIn, a document, the conversation, or a watch run), and with their agreement, decide for each finding: `match: \"same\"` when it is one of their skills under another wording, with its `skill_id` and an `evidence` line in your words (what was done, where, when; no quote, no name of another person) and a public https `url` if there is one: it is kept as a proof, visible to the user alone, nothing to confirm; `match: \"refines\"` when it adds a nuance to one of their skills, with its `skill_id` and a better description in both languages (description_fr, description_en): the user accepts or dismisses it on their profile; `match: \"new\"` only when none of their skills covers it, with label_fr and label_en (2 to 80 characters, concrete), an optional short description and a `sector_id` from `list_my_skills` (or the site's themes): it arrives « to confirm ». Never send the CV or personal details. A new skill close to an existing one comes back in `close_to_existing` with that skill's id: resend it as same or refines, or with `really_different: true` only if the user says it differs. To say what the user offers in a whole sector, use `propose_sector_descriptions`. For a LinkedIn address, use `update_entity` on their profile instead.",
  inputSchema: {
    origin: z.enum(["cv", "linkedin", "conversation", "document", "veille"]).describe("Where you read these skills; veille for a scheduled watch run."),
    skills: z.array(z.object({
      match: z.enum(["same", "refines", "new"]).default("new").describe("same: a proof of an existing skill; refines: a nuance of an existing skill; new: none of their skills covers it."),
      skill_id: z.string().uuid().optional().describe("For same and refines: the id of the existing skill, from list_my_skills."),
      evidence: z.string().max(300).optional().describe("What was found, in one line and your words (what, where, when). Required for same."),
      url: z.string().url().optional().describe("A public https page showing it, if any."),
      sector_id: z.string().uuid().optional().describe("For new: the sector (a site theme) it belongs to."),
      label: z.string().min(2).max(80).describe("The skill, in the user's language (for same and refines, the wording you found)."),
      label_fr: z.string().max(80).optional().describe("The skill in French. Always send it, with label_en: the site shows the interface language."),
      label_en: z.string().max(80).optional().describe("The skill in English."),
      category: z.enum(["SKILLS", "TOOLS", "MENTORSHIP", "VOLUNTEER"]).default("SKILLS")
        .describe("SKILLS a know-how, TOOLS a tool or method they master, MENTORSHIP something they can teach, VOLUNTEER something they give time for."),
      description: z.string().max(300).optional().describe("One sentence in your words, in the user's language; no quote from the CV."),
      description_fr: z.string().max(300).optional().describe("The same sentence in French."),
      description_en: z.string().max(300).optional().describe("The same sentence in English."),
      really_different: z.boolean().default(false).describe("The user said it differs from the close skill they already have."),
    })).min(1).max(30),
  },
  annotations: { readOnlyHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ origin, skills }, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const client = supabaseForToken(ctx.getToken() ?? "");
    const { data: existing, error: readError } = await client.from("capabilities")
      .select("id, label, label_i18n, status").eq("owner_type", "profile").eq("owner_id", userId);
    if (readError) return { content: [{ type: "text", text: readError.message }], isError: true };
    const { send, close } = splitProposed(skills, existing);
    let result = Object({ added: [], proofs: [], nuances: [], skipped: [], waiting_for_confirmation: null });
    if (send.length) {
      const { data, error } = await client.rpc("propose_my_skills", { p_skills: send, p_origin: origin });
      if (error) return { content: [{ type: "text", text: error.message }], isError: true };
      result = Object(data ?? result);
    }
    const payload = {
      added: result.added,
      proofs_kept: result.proofs ?? [],
      nuances_to_accept: result.nuances ?? [],
      already_there: result.skipped,
      close_to_existing: close,
      waiting_for_confirmation: result.waiting_for_confirmation,
      confirm_url: `${SITE}/users/${userId}?tab=services`,
      next_step: "Tell the user what was kept as proof, which nuances and new skills wait for them (confirm_url), and ask about each close one before resending it as same, refines or really different.",
    };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: { ...payload } };
  },
});
