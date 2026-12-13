import { defineTool } from "@lovable.dev/mcp-js";
import { supabaseForToken } from "../supabase";
import { PAGES } from "../links";

/** Les cas d'usage probables de la personne, leur score et les signaux qui les portent (lot B). */
export default defineTool({
  name: "get_my_use_case",
  title: "Get the user's likely use cases",
  description:
    "Return the user's likely use cases on changethegame with their score, whether the user confirmed them, and the signals behind each (platform activity such as quests, guilds, services, organisations, territories, shares, plus the signals you shared). A score of 3 or more means the case is recognised; it stays a guess until the user confirms it. Also returns the signals you shared, with their ids, so you can erase some with forget_signals.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_input, ctx) => {
    if (!ctx.getUserId()) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const client = supabaseForToken(ctx.getToken() ?? "");
    const [scores, signals] = await Promise.all([
      client.rpc("use_case_scores"),
      client
        .from("profile_signals")
        .select("id, signal_type, source, value, evidence, weight, expires_at, confirmed_at")
        .order("created_at", { ascending: false }),
    ]);
    if (scores.error) return { content: [{ type: "text", text: scores.error.message }], isError: true };
    // slice.call: same list, typed loosely enough for the SDK 3 JSON result type
    // (annotations are erased in the generated function, so a cast would not do).
    const payload = {
      use_cases: Array.prototype.slice.call(Array.from(Object(scores.data ?? []))),
      recognised_from_score: 3,
      shared_signals: Array.prototype.slice.call(Array.from(Object(signals.data ?? []))),
      signals_settings_url: PAGES.visibility,
      advice: "Present the top cases as a question ('You seem to run a network, is that right?'), never as a conclusion.",
    };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: { ...payload } };
  },
});
