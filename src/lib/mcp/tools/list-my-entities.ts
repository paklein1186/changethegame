import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { guildUrl, questUrl, SITE } from "../links";

export default defineTool({
  name: "list_my_entities",
  title: "List the entities I belong to",
  description:
    "List everything the signed-in user administers, stewards or belongs to on changethegame — organisations, guilds, quests, territories they steward, courses they author and quest needs they wrote — with their role, so you can read one with `get_entity` and change its public profile with `update_entity`.",
  inputSchema: {
    limit: z.number().int().min(1).max(100).default(50).describe("Maximum number of rows per kind."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ limit }, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const supabase = supabaseForToken(ctx.getToken() ?? "");
    const max = limit ?? 50;

    const [companyRoles, contactOf, guildRoles, questRoles, stewardships, courses, needs] = await Promise.all([
      supabase.from("company_members").select("company_id, role").eq("user_id", userId).limit(max),
      supabase.from("companies").select("id, name").eq("contact_user_id", userId).eq("is_deleted", false).limit(max),
      supabase.from("guild_members").select("guild_id, role").eq("user_id", userId).limit(max),
      supabase.from("quest_participants").select("quest_id, role, access_level").eq("user_id", userId).limit(max),
      supabase
        .from("trust_edges")
        .select("to_node_id")
        .eq("from_node_type", "profile")
        .eq("from_node_id", userId)
        .eq("to_node_type", "territory")
        .eq("edge_type", "stewardship")
        .eq("status", "active")
        .limit(max),
      supabase.from("courses").select("id, title, is_published").eq("owner_user_id", userId).eq("is_deleted", false).limit(max),
      supabase.from("quest_needs").select("id, title, quest_id, status").eq("created_by_user_id", userId).limit(max),
    ]);
    const failed = [companyRoles, contactOf, guildRoles, questRoles, stewardships, courses, needs].find((r) => r.error);
    if (failed?.error) return { content: [{ type: "text", text: failed.error.message }], isError: true };

    const companyIds = [...new Set([...(companyRoles.data ?? []).map((r) => String(r.company_id)), ...(contactOf.data ?? []).map((r) => String(r.id))])];
    const guildIds = (guildRoles.data ?? []).map((r) => String(r.guild_id));
    const questIds = (questRoles.data ?? []).map((r) => String(r.quest_id));
    const territoryIds = (stewardships.data ?? []).map((r) => String(r.to_node_id));

    const [companies, guilds, quests, territories] = await Promise.all([
      companyIds.length ? supabase.from("companies").select("id, name").in("id", companyIds).eq("is_deleted", false) : Promise.resolve({ data: [] }),
      guildIds.length ? supabase.from("guilds").select("id, name").in("id", guildIds).eq("is_deleted", false) : Promise.resolve({ data: [] }),
      questIds.length ? supabase.from("quests").select("id, title, status").in("id", questIds).eq("is_deleted", false) : Promise.resolve({ data: [] }),
      territoryIds.length ? supabase.from("territories").select("id, name, level").in("id", territoryIds).eq("is_deleted", false) : Promise.resolve({ data: [] }),
    ]);

    const companyRole = new Map((companyRoles.data ?? []).map((r) => [String(r.company_id), r.role]));
    const guildRole = new Map((guildRoles.data ?? []).map((r) => [String(r.guild_id), r.role]));
    const questRole = new Map((questRoles.data ?? []).map((r) => [String(r.quest_id), r]));
    const contactIds = new Set((contactOf.data ?? []).map((r) => String(r.id)));

    const payload = {
      organisations: ((companies.data ?? []) as Array<{ id: string; name: string }>).map((c) => ({
        id: c.id,
        name: c.name,
        my_role: companyRole.get(c.id) ?? null,
        is_contact: contactIds.has(c.id),
        url: `${SITE}/companies/${c.id}`,
      })),
      guilds: ((guilds.data ?? []) as Array<{ id: string; name: string }>).map((g) => ({
        id: g.id,
        name: g.name,
        my_role: guildRole.get(g.id) ?? null,
        url: guildUrl(g.id),
      })),
      quests: ((quests.data ?? []) as Array<{ id: string; title: string; status: string }>).map((q) => {
        const row = questRole.get(q.id);
        return { id: q.id, title: q.title, status: q.status, my_role: row?.role ?? null, my_access_level: row?.access_level ?? null, url: questUrl(q.id) };
      }),
      territories_i_steward: (territories.data ?? []) as Array<{ id: string; name: string; level: string }>,
      courses_i_author: courses.data ?? [],
      needs_i_wrote: needs.data ?? [],
      next_steps: ["get_entity reads one of them in full; update_entity changes its public profile with the user's rights."],
    };
    return {
      content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
      structuredContent: { ...payload },
    };
  },
});
