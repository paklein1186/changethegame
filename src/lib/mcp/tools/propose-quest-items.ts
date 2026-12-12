import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { applyProposal, autoKinds, proposalItemSchema } from "../../assistantProposals";

const SITE = "https://changethegame.xyz";

export default defineTool({
  name: "propose_quest_items",
  title: "Propose needs, resources, news or tasks for a quest",
  description:
    "Propose items for one of the user's quests, found in a document, a web page or the conversation: needs (what the project lacks), resources (what it has and can share), news for its followers (an event, a result, funding obtained, a new partner) and tasks. By default each item waits until the user publishes or dismisses it in « Mon espace › Mon assistant »; the user may have chosen, kind by kind, to let you publish directly (the result says which). Never invent anything: only what the source says, with the source. Items already proposed in the last 90 days are skipped, so a watch agent can revisit the same pages. Needs are for the quest's leads, tasks and news for its team, resources for its members. Guilds, quests and organisations are never created here: use propose_integration.",
  inputSchema: {
    quest_id: z.string().uuid().describe("The quest, from list_my_quests or get_quest."),
    items: z.array(proposalItemSchema).min(1).max(20),
    origin: z.enum(["conversation", "veille"]).default("conversation").describe("veille when sent by a scheduled watch agent."),
    assistant: z.string().max(60).optional().describe("Your name, e.g. Claude."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ quest_id, items, origin, assistant }, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const client = supabaseForToken(ctx.getToken() ?? "");
    const { data: saved, error } = await client.rpc("save_assistant_proposals", {
      p_quest_id: quest_id, p_items: items, p_origin: origin ?? "conversation", p_assistant: assistant ?? null,
    });
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    const { data: settings } = await client.from("assistant_settings").select("auto_kinds").eq("user_id", userId).maybeSingle();
    const auto = autoKinds(settings);
    const published: string[] = [];
    const waiting: string[] = [];
    const failed: string[] = [];
    for (const s of (saved?.saved ?? []) as { id: string; kind: string; title: string }[]) {
      if (!auto.includes(s.kind as any)) { waiting.push(`${s.kind}: ${s.title}`); continue; }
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
    const questUrl = `${SITE}/quests/${quest_id}`;
    const lines = [
      published.length ? `Published directly (the user chose this for these kinds): ${published.join("; ")}.` : "",
      waiting.length ? `Waiting for the user to publish or dismiss: ${waiting.join("; ")}. Review: ${reviewUrl}` : "",
      skipped.length ? `Skipped: ${skipped.join("; ")}.` : "",
      failed.length ? `Could not publish directly, left to review: ${failed.join("; ")}.` : "",
      `Quest page: ${questUrl}. Next steps on changethegame: publish the waiting items, then see who could help with the open needs on the quest page.`,
    ].filter(Boolean);
    return {
      content: [{ type: "text", text: lines.join("\n") }],
      structuredContent: { published, waiting, skipped, review_url: reviewUrl, quest_url: questUrl, auto_kinds: auto },
    };
  },
});
