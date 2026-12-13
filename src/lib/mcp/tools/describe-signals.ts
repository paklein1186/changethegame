import { defineTool } from "@lovable.dev/mcp-js";
import { supabaseForToken } from "../supabase";
import { PAGES } from "../links";

/**
 * Le catalogue des signaux et les règles de lecture (lot B, note « Signaux et collèges »). L'assistant le lit avant
 * share_signals : types fermés, valeurs courtes, jamais de contenu.
 */
export default defineTool({
  name: "describe_signals",
  title: "Describe the signals you may share",
  description:
    "Return the closed list of signal types changethegame accepts (each tied to one of twelve use cases, with a weight and examples), the allowed sources and the reading rules. Call it before share_signals. Use it to recognise how the user uses changethegame: project initiator, entrepreneur, organisation, funder, investor, network, place, territory manager, contributor, trainer, creative or steward.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_input, ctx) => {
    const { data, error } = await supabaseForToken(ctx.getToken() ?? "")
      .from("profile_signal_types")
      .select("code, use_case, weight, label_en, examples")
      .order("use_case");
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    const payload = {
      rules: [
        "Read only what the user gave you or allowed for this purpose (a pasted link, a dropped document, a connector they enabled for it). Never search for them elsewhere.",
        "Send extracted signals, never content: a domain (not the address), a job title (not the signature), a page type (not the page), a document kind (not its text). No names of other people.",
        "value: one line, 120 characters at most. evidence: where it comes from, one line, 200 characters at most (e.g. 'e-mail domain', 'LinkedIn company page').",
        "Ask the user before sharing, and tell them what you shared. They see and erase every signal in Settings › Visibility; signals are erased after 90 days unless they confirm the use case.",
        "A use case is only a guess until the user confirms it with confirm_use_case.",
      ],
      sources: ["conversation", "lien", "email", "boite_mail", "agenda", "document", "connecteur", "registre"],
      types: data ?? [],
      signals_settings_url: PAGES.visibility,
      next_steps: ["share_signals sends what you extracted, once the user agrees; they see and erase it at signals_settings_url."],
    };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: { ...payload } };
  },
});
