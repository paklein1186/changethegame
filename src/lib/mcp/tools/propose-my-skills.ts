import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { splitProposed } from "../skills";

const SITE = "https://changethegame.xyz";

export default defineTool({
  name: "propose_my_skills",
  title: "Propose skills to my profile from my CV, LinkedIn or our conversation",
  description:
    "Read `list_my_skills` first. When the user shares their CV, LinkedIn profile, a document about their work, or talks about what they do, and agrees, send the skills you recognise (concrete, in your own words, 2 to 80 characters, at most 30) so they can confirm them on their profile. Never send the CV, a quote or personal details: only skill names and an optional short description in your words, each in both French and English (label_fr, label_en, description_fr, description_en): the site shows the reader's interface language. They arrive « to confirm », visible to the user alone; once confirmed, people can book them through the user's free discovery call. Skills the user already has (confirmed, to confirm, or removed before) are left out, and so are wordings close to one they already have: tell the user, and resend one with `really_different: true` only if they say it differs. Skills are grouped on the profile by sector (a theme shared across the site); to say what the user offers in a sector, use `propose_sector_descriptions` rather than adding near-duplicates. For a LinkedIn address, use `update_entity` on their profile instead.",
  inputSchema: {
    origin: z.enum(["cv", "linkedin", "conversation", "document"]).describe("Where you read these skills."),
    skills: z.array(z.object({
      label: z.string().min(2).max(80).describe("The skill, in the user's language."),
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
      .select("label, label_i18n, status").eq("owner_type", "profile").eq("owner_id", userId);
    if (readError) return { content: [{ type: "text", text: readError.message }], isError: true };
    const { send, close } = splitProposed(skills, existing);
    let result = Object({ added: [], skipped: [], waiting_for_confirmation: null });
    if (send.length) {
      const { data, error } = await client.rpc("propose_my_skills", { p_skills: send, p_origin: origin });
      if (error) return { content: [{ type: "text", text: error.message }], isError: true };
      result = Object(data ?? result);
    }
    const payload = {
      added: result.added,
      already_there: result.skipped,
      close_to_existing: close,
      waiting_for_confirmation: result.waiting_for_confirmation,
      confirm_url: `${SITE}/users/${userId}`,
      next_step: "Tell the user which skills were added and where to confirm them (confirm_url, or « À traiter » on their home); ask about each close one before resending it.",
    };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: { ...payload } };
  },
});
