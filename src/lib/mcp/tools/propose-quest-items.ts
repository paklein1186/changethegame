import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { applyProposal, autoKinds, mayAutoApply, proposalItemSchema } from "../../assistantProposals";

const SITE = "https://changethegame.xyz";

export default defineTool({
  name: "propose_quest_items",
  title: "Propose needs, resources, news, tasks, projects or actors",
  description:
    "Propose items found in a document, a web page, an e-mail, a shared drive or the conversation. On one of the user's quests (quest_id): needs (what the project lacks), resources (what it has and can share), news for its followers (an event, a result, funding obtained, a new partner), tasks, and actors (partner, funder, sponsor, place). On a guild (guild_id): new projects of its network and actors joining it. By default each item waits until the user publishes or dismisses it in « Mon espace › Mon assistant »; the user may have chosen, kind by kind, to let you publish needs, resources, news or tasks directly, from public sources only unless they also allowed internal ones (the result says which). Projects and actors always wait for the user: a project becomes a quest only once the user (or the guild's coordination) agrees, an actor already on changethegame (find its id with find_existing) is linked pending its own agreement, and an actor not on changethegame gets a page awaiting its claim only when the user clicks to add it (an existing page with the same name or website is reused, never duplicated). Mark source_visibility interne for anything from an e-mail, a drive, a chat, your conversations with the user or a private document. When a conversation mentions something about one of the user's quests or guilds, offer to send it here, and send it once they agree. Never invent anything: only what the source says, with the source. Items already proposed in the last 90 days are skipped, so a watch agent can revisit the same pages. Needs are for the quest's leads, tasks and news for its team, resources and actors for its members.",
  inputSchema: {
    quest_id: z.string().uuid().optional().describe("The quest, from list_my_quests or get_quest. Give a quest or a guild, not both."),
    guild_id: z.string().uuid().optional().describe("The guild, from list_my_guilds, for new projects and actors of its network."),
    items: z.array(proposalItemSchema).min(1).max(20),
    origin: z.enum(["conversation", "veille"]).default("conversation").describe("veille when sent by a scheduled watch agent."),
    assistant: z.string().max(60).optional().describe("Your name, e.g. Claude."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ quest_id, guild_id, items, origin, assistant }, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    if (!quest_id === !guild_id) return { content: [{ type: "text", text: "Give a quest_id or a guild_id, not both." }], isError: true };
    const client = supabaseForToken(ctx.getToken() ?? "");
    const { data: saved, error } = await client.rpc("save_assistant_proposals", {
      p_quest_id: quest_id ?? null, p_items: items, p_origin: origin ?? "conversation", p_assistant: assistant ?? null, p_guild_id: guild_id ?? null,
    });
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    const { data: settings } = await client.from("assistant_settings").select("auto_kinds, auto_internal").eq("user_id", userId).maybeSingle();
    const auto = autoKinds(settings);
    const published: string[] = [];
    const waiting: string[] = [];
    const failed: string[] = [];
    for (const s of (saved?.saved ?? []) as { id: string; kind: string; title: string; source_visibility: string }[]) {
      if (!mayAutoApply(s, settings)) { waiting.push(`${s.kind}: ${s.title}`); continue; }
      const { data: row } = await client.from("assistant_proposals").select("*").eq("id", s.id).maybeSingle();
      try {
        await applyProposal(client, userId, row, true);
        published.push(`${s.kind}: ${s.title}`);
      } catch (e) {
        // Refusé par les règles de la table : la proposition reste à valider.
        failed.push(`${s.kind}: ${s.title} (${e && typeof e === "object" && "message" in e ? String(e.message) : "refused"})`);
        waiting.push(`${s.kind}: ${s.title}`);
      }
    }
    const skipped: string[] = [];
    for (const s of (saved?.skipped ?? []) as { title: string; reason: string }[]) skipped.push(`${s.title} (${s.reason})`);
    const reviewUrl = `${SITE}/work?tab=assistant`;
    const questUrl = quest_id ? `${SITE}/quests/${quest_id}` : `${SITE}/guilds/${guild_id}`;
    const lines = [
      published.length ? `Published directly (the user chose this for these kinds): ${published.join("; ")}.` : "",
      waiting.length ? `Waiting for the user to publish or dismiss: ${waiting.join("; ")}. Review: ${reviewUrl}` : "",
      skipped.length ? `Skipped: ${skipped.join("; ")}.` : "",
      failed.length ? `Could not publish directly, left to review: ${failed.join("; ")}.` : "",
      quest_id
        ? `Quest page: ${questUrl}. Next steps on changethegame: publish the waiting items, then see who could help with the open needs on the quest page.`
        : `Guild page: ${questUrl}. Next steps on changethegame: validate the proposed projects and actors; an actor not on changethegame gets its page (awaiting its claim) and joins the network in one click, with an invitation to claim it that the user sends themselves.`,
    ].filter(Boolean);
    return {
      content: [{ type: "text", text: lines.join("\n") }],
      structuredContent: { published, waiting, skipped, review_url: reviewUrl, page_url: questUrl, auto_kinds: auto, auto_internal: settings?.auto_internal === true },
    };
  },
});
