import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { PAGES } from "../links";

/** Transmettre des signaux typés et courts (lot B). La base refuse les types inconnus et le texte long. */
export default defineTool({
  name: "share_signals",
  title: "Share signals about how the user uses changethegame",
  description:
    "Store short, typed, sourced signals that help recognise the user's use case (see describe_signals for the types and rules). Only extracted facts, never content: a domain, a title, a page type. Ask the user first and tell them what you shared; they can see and erase each signal in Settings › Visibility. At most 20 per call. Returns how many were saved and why others were refused.",
  inputSchema: {
    signals: z
      .array(
        z.object({
          type: z.string().trim().min(2).max(60).describe("A signal type code from describe_signals."),
          source: z
            .enum(["conversation", "lien", "email", "boite_mail", "agenda", "document", "connecteur", "registre"])
            .describe("Where it comes from: conversation, lien (pasted link), email (address domain), boite_mail, agenda, document, connecteur (a connected tool), registre (public register)."),
          value: z.string().trim().min(1).max(120).describe("The extracted fact, one short line: a domain, a title, a URL the user gave."),
          evidence: z.string().trim().max(200).optional().describe("How you know it, one short line, e.g. 'e-mail domain'."),
          weight: z.number().int().min(1).max(3).optional().describe("Lower the catalogue weight if you are unsure; it can never be raised."),
        }),
      )
      .min(1)
      .max(20),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ signals }, ctx) => {
    if (!ctx.getUserId()) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const { data, error } = await supabaseForToken(ctx.getToken() ?? "").rpc("share_profile_signals", { p_signals: signals });
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    const result = Object(data ?? {});
    // slice.call: same list, typed loosely enough for the SDK 3 JSON result type
    // (annotations are erased in the generated function, so a cast would not do).
    const payload = {
      saved: Number(result.saved ?? 0),
      refused: Array.prototype.slice.call(Array.from(Object(result.refused ?? []))),
      signals_settings_url: PAGES.visibility,
      next: "Call get_my_use_case to see the likely use cases, then ask the user which one or two fit and record their answer with confirm_use_case.",
    };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: { ...payload } };
  },
});
