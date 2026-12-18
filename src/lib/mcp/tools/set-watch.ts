import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { cadenceCron, cleanSources, isWatchLimitError, watchPrompt } from "../../assistantWatch";

const SITE = "https://changethegame.xyz";

export default defineTool({
  name: "set_watch",
  title: "Set up a watch on the user's projects",
  description:
    "Create or change a watch: what a scheduled task in the user's own assistant should follow (a guild, some of its quests, web sources, and in plain words which connected sources it may read: mailbox, drive, chat…) and how often. Offer it once a network or its projects are on changethegame (after an integration dossier is validated, or when the user asks to keep a quest up to date). The result gives the scheduled task to install in the user's assistant (name, cron, prompt): if your client can create scheduled tasks, offer to create it with exactly that prompt; otherwise tell the user to ask you « lance ma veille » when they want. Pass active false to pause a watch. A person has 3 active watches at most (platform superadmins have no limit); a paused watch does not count, so pause one to make room.",
  inputSchema: {
    watch_id: z.string().uuid().optional().describe("To change an existing watch (from get_watch); leave out to create one."),
    label: z.string().trim().min(1).max(120).optional().describe("A short name, e.g. the network's name. Required to create."),
    guild_id: z.string().uuid().optional().describe("The guild to follow (new projects and actors of its network)."),
    quest_ids: z.array(z.string().uuid()).max(30).optional().describe("Quests to follow (needs, resources, news, tasks, actors)."),
    sources: z.array(z.object({ url: z.string().max(500), label: z.string().max(120).optional() })).max(40).optional()
      .describe("Public pages to revisit: the network's site, news pages, partners' pages, calls for projects (https only)."),
    other_sources: z.string().max(1000).optional().describe("In plain words, what else the assistant may read for this watch, as the user said it (e.g. « les e-mails avec les partenaires du projet », « le Drive Coordination »)."),
    cadence: z.enum(["quotidienne", "hebdomadaire", "mensuelle"]).optional().describe("How often; weekly by default."),
    active: z.boolean().optional(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ watch_id, label, guild_id, quest_ids, sources, other_sources, cadence, active }, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const client = supabaseForToken(ctx.getToken() ?? "");
    const fields = Object({});
    if (label !== undefined) fields.label = label;
    if (guild_id !== undefined) fields.guild_id = guild_id;
    if (quest_ids !== undefined) fields.quest_ids = quest_ids;
    if (sources !== undefined) fields.sources = cleanSources(sources);
    if (other_sources !== undefined) fields.other_sources = other_sources.trim() || null;
    if (cadence !== undefined) fields.cadence = cadence;
    if (active !== undefined) fields.active = active;
    let result;
    if (watch_id) {
      result = await client.from("assistant_watches").update(fields).eq("id", watch_id).eq("user_id", userId).select("*");
    } else {
      if (!label) return { content: [{ type: "text", text: "Give the watch a label." }], isError: true };
      if (!guild_id && !(quest_ids ?? []).length) return { content: [{ type: "text", text: "Follow a guild or at least one quest." }], isError: true };
      result = await client.from("assistant_watches").insert({ ...fields, user_id: userId }).select("*");
    }
    if (result.error && isWatchLimitError(result.error)) {
      return { content: [{ type: "text", text: "The user already has 3 active watches, the limit. Ask which one to pause (set_watch with that watch_id and active false), then try again; or create this one with active false." }], isError: true };
    }
    if (result.error) return { content: [{ type: "text", text: result.error.message }], isError: true };
    const row = Object((result.data ?? [])[0] ?? null);
    if (!row.id) return { content: [{ type: "text", text: "Watch not found." }], isError: true };
    const task = { name: `Veille changethegame : ${row.label}`, cron: cadenceCron(row.cadence), prompt: watchPrompt(row) };
    const lines = [
      `Watch « ${row.label} » ${watch_id ? "updated" : "created"} (id ${row.id}), ${row.cadence}${row.active ? "" : ", paused"}.`,
      row.active
        ? `Scheduled task to install in the user's assistant — name: ${task.name}; schedule (cron): ${task.cron}; prompt:\n${task.prompt}`
        : "Paused: remove or pause the scheduled task in the user's assistant too.",
      `The user sees and pauses their watches in Mon espace › Mon assistant: ${SITE}/work?tab=assistant`,
    ];
    return {
      content: [{ type: "text", text: lines.join("\n\n") }],
      structuredContent: { watch: row, scheduled_task: task, review_url: `${SITE}/work?tab=assistant` },
    };
  },
});
