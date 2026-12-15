import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { SITE, valueProblem } from "../entityProfiles";
import { readGuildQuestProposal } from "../../guildQuestProposalOutcome";

/**
 * Proposer une quête à une guilde (décision de PA, 11/12) : la proposition attend la décision de la coordination de la
 * guilde, qui l'active ou la refuse. Quand la personne administre déjà la guilde, pas de seconde validation par sa
 * propre guilde (PA, 2026-12-15) : la base crée la quête tout de suite, et l'outil rend son adresse.
 */
export default defineTool({
  name: "propose_quest_to_guild",
  title: "Propose a quest to a guild",
  description:
    "Propose a new quest (project) to a guild the user belongs to. When the user administers that guild, the quest is created at once in the guild, with the user as its lead, and the answer gives its quest_url: there is no second validation by their own guild. Otherwise (for example a network such as Trois-Tiers that the user does not administer) nothing is created yet: the guild's coordination receives the proposal and activates it (the quest is then created in the guild, with the user as its lead) or declines it, and the user is notified. Only members of the guild can propose. Use list_my_guilds to find the guild id. If quests with the same name already exist, the tool lists them instead of proposing: call again with confirm_new only if none is the same project.",
  inputSchema: {
    guild_id: z.string().uuid().describe("The guild to propose the quest to (from list_my_guilds)."),
    title: z.string().trim().min(3).max(200).describe("The quest's title, in the user's own words."),
    description: z.string().trim().max(5000).optional().describe("What the quest is about: aim, people, first steps."),
    why: z.string().trim().max(1000).optional().describe("Why this guild: how the quest fits its purpose."),
    assistant: z.string().trim().max(80).optional().describe("Your name, e.g. Claude, shown to the coordination."),
    confirm_new: z.boolean().optional().describe("Set to true after checking that the listed existing quests are different projects."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  handler: async ({ guild_id, title, description, why, assistant, confirm_new }, ctx) => {
    if (!ctx.getUserId()) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const supabase = supabaseForToken(ctx.getToken() ?? "");

    const problems = [valueProblem("title", title), valueProblem("description", description ?? null), valueProblem("why", why ?? null)]
      .filter((p) => !!p);
    if (problems.length) return { content: [{ type: "text", text: problems.join("\n") }], isError: true };

    if (!confirm_new) {
      const { data: same } = await supabase.rpc("find_integration_project_matches", { p_titles: [title] });
      // Object() garde un type lisible une fois les annotations effacées par l'empaquetage.
      const existing = Array.from(Object(same ?? []), (row) => Object(row)).map((m) => ({
        kind: m.kind, id: m.id, name: m.name, status: m.status,
        url: m.kind === "guild" ? `${SITE}/guilds/${m.id}` : `${SITE}/quests/${m.id}`,
      }));
      if (existing.length) {
        const payload = {
          proposed: false,
          existing_with_same_name: existing,
          advice: "Something with this name already exists. Ask the user whether it is the same project; if not, call again with confirm_new: true.",
        };
        return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: { ...payload } };
      }
    }

    const { data: id, error } = await supabase.rpc("propose_guild_quest", {
      p_guild_id: guild_id, p_title: title, p_description: description ?? null, p_why: why ?? null, p_assistant: assistant ?? null,
    });
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    const outcome = await readGuildQuestProposal(supabase, String(id));
    if (outcome.questId) {
      const created = {
        proposed: true,
        created: true,
        proposal_id: String(id),
        status: "accepted",
        quest_id: outcome.questId,
        quest_url: `${SITE}/quests/${outcome.questId}`,
        next: "The user administers this guild, so the quest is created and published in it, with the user as its lead: no validation by the guild is needed. Give the user the quest_url; they complete it (class, register, cadre) from its page.",
      };
      return { content: [{ type: "text", text: JSON.stringify(created, null, 2) }], structuredContent: { ...created } };
    }
    const payload = {
      proposed: true,
      created: false,
      proposal_id: String(id),
      status: "pending",
      next: "The guild's coordination decides. The user is notified when the quest is activated (they become its lead) or declined. list_my_quest_proposals shows where it stands.",
    };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: { ...payload } };
  },
});
