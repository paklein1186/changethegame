import { defineTool } from "@lovable.dev/mcp-js";
import { supabaseForToken } from "../supabase";
import { PAGES, userUrl } from "../links";

export default defineTool({
  name: "whoami",
  title: "Who am I",
  description:
    "Return the changethegame profile of the signed-in user: name, headline, XP, level and wallet balances (Coins, $CTG, Credits, Biopoints).",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_input, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const client = supabaseForToken(ctx.getToken() ?? "");
    // Balances are readable only through my_profile_balances (the person's own, never someone else's).
    const [{ data, error }, balances] = await Promise.all([
      client
        .from("profiles")
        .select("user_id, name, headline, bio, location, xp_total, xp_level, persona_type, current_plan_code")
        .eq("user_id", userId)
        .maybeSingle(),
      client.rpc("my_profile_balances"),
    ]);
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    if (!data) return { content: [{ type: "text", text: "No profile found for this account." }], isError: true };
    const payload = {
      profile: { ...data, ...((balances.data as Record<string, unknown> | null) ?? {}) },
      profile_url: userUrl(userId),
      next_steps: [
        `what_awaits_me: what is waiting for them (decisions, next steps, tasks, bookings).`,
        `Their own space (tasks, quests, services, bookings, wallet): ${PAGES.space}; settings: ${PAGES.profileSettings}.`,
      ],
    };
    return {
      content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
      structuredContent: { ...payload },
    };
  },
});
