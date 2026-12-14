import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { entityColumns, entityPath, pickColumns, pickPatch, specOf } from "../entityProfiles";

export default defineTool({
  name: "update_entity",
  title: "Update an entity's public profile",
  description:
    "Change the public profile of an organisation, guild, quest, territory, course, quest need or the user's own profile, with the signed-in user's own rights: the platform refuses what its website would refuse. Only public profile fields can change (see `editable_fields` from get_entity), plus topics and territories where the entity has them; balances, verification, visibility, members and roles never can, and new guilds, quests or needs are proposed with `propose_integration`, not created here. Never write placeholder text or generated images: leave a field empty instead. An image field (a quest's cover_image_url, logo_url, banner_url, avatar_url) takes only an https image address the user gave you. A quest's status changes with `set_quest_status`. The change is applied immediately; tell the user what you changed.",
  inputSchema: {
    type: z.enum(["organisation", "guild", "quest", "territory", "course", "need", "profile"]).describe("Kind of entity."),
    id: z.string().uuid().optional().describe("Entity id. Omit for `profile` (the user's own)."),
    changes: z
      .record(z.string(), z.string().nullable())
      .optional()
      .describe("Fields to change, e.g. {\"description\": \"…\", \"website_url\": \"https://…\"}. An empty string or null empties the field."),
    topics: z
      .array(z.string().min(1).max(80))
      .max(20)
      .optional()
      .describe("Replace the entity's topics with these existing topic names (organisations, guilds, quests, courses)."),
    territory_ids: z
      .array(z.string().uuid())
      .max(20)
      .optional()
      .describe("Replace the entity's territories with these territory ids, the first being the main one (organisations, guilds, quests, courses and the user's own profile). Find ids with find_existing."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ type, id, changes, topics, territory_ids }, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const spec = specOf(type);
    const targetId = type === "profile" ? userId : id;
    if (!targetId) return { content: [{ type: "text", text: "An id is required for this type." }], isError: true };
    if (type === "profile" && id && id !== userId) {
      return { content: [{ type: "text", text: "Only the user's own profile can be changed." }], isError: true };
    }
    if (topics && !spec.topics) return { content: [{ type: "text", text: `A ${type} has no topics.` }], isError: true };
    if (territory_ids && !spec.territories) return { content: [{ type: "text", text: `A ${type} has no territories.` }], isError: true };

    const { patch, rejected } = pickPatch(type, changes ?? {});
    if (rejected.length) return { content: [{ type: "text", text: `Nothing was changed:\n- ${rejected.join("\n- ")}` }], isError: true };
    if (!Object.keys(patch).length && !topics && !territory_ids) {
      return { content: [{ type: "text", text: "Nothing to change." }], isError: true };
    }

    const supabase = supabaseForToken(ctx.getToken() ?? "");
    const { data: current, error: readError } = await supabase.from(String(spec.table)).select(entityColumns(type)).eq(String(spec.idColumn), targetId).maybeSingle();
    if (readError) return { content: [{ type: "text", text: readError.message }], isError: true };
    if (!current) return { content: [{ type: "text", text: `No ${type} ${targetId} visible to this user.` }], isError: true };

    // Tout est vérifié avant d'écrire : un thème ou un territoire inconnu n'est ni créé ni ignoré en silence.
    let topicIds = new Array<string>();
    if (topics) {
      const { data: all, error } = await supabase.from("topics").select("id, name").eq("is_deleted", false).limit(5000);
      if (error) return { content: [{ type: "text", text: error.message }], isError: true };
      const byName = new Map((all ?? []).map((t) => [String(t.name).trim().toLowerCase(), String(t.id)]));
      const unknown = topics.filter((n) => !byName.has(n.trim().toLowerCase()));
      if (unknown.length) {
        return { content: [{ type: "text", text: `Nothing was changed: unknown topics ${unknown.join(", ")}. Use existing topic names only.` }], isError: true };
      }
      topicIds = [...new Set(topics.map((n) => byName.get(n.trim().toLowerCase()) as string))];
    }
    const territoryIds = [...new Set(territory_ids ?? [])];
    if (territoryIds.length) {
      const { data: found, error } = await supabase.from("territories").select("id").in("id", territoryIds).eq("is_deleted", false);
      if (error) return { content: [{ type: "text", text: error.message }], isError: true };
      const known = new Set((found ?? []).map((t) => String(t.id)));
      const unknown = territoryIds.filter((t) => !known.has(t));
      if (unknown.length) return { content: [{ type: "text", text: `Nothing was changed: unknown territories ${unknown.join(", ")}.` }], isError: true };
    }

    const done: string[] = [];
    if (Object.keys(patch).length) {
      const { data: updated, error } = await supabase.from(String(spec.table)).update(patch).eq(String(spec.idColumn), targetId).select(spec.idColumn);
      if (error) return { content: [{ type: "text", text: `Nothing was changed: ${error.message}` }], isError: true };
      // La base n'écrit rien, sans erreur, quand les droits manquent : on le dit plutôt que d'annoncer un succès, et on
      // propose de suggérer la modification aux responsables de la fiche (demande de PA, 2026-12-14).
      if (!updated || updated.length === 0) {
        const suggestible = ["organisation", "guild", "quest"].includes(type);
        const hint = suggestible
          ? ` The user does not manage this ${type}. Offer to send the same change to the people who manage it with suggest_entity_edit (same type, id and changes, plus a short reason); they accept or decline it.`
          : "";
        return {
          content: [{ type: "text", text: `Nothing was changed: this user's rights on changethegame do not allow editing this ${type}.${hint}` }],
          structuredContent: { changed: false, can_suggest: suggestible, suggest_tool: suggestible ? "suggest_entity_edit" : null },
          isError: true,
        };
      }
      done.push(`fields: ${Object.keys(patch).join(", ")}`);
    }

    const links = [
      ...(topics && spec.topics ? [{ cfg: spec.topics, rows: topicIds.map((topic_id) => ({ topic_id })), label: "topics" }] : []),
      ...(territory_ids && spec.territories
        ? [{ cfg: spec.territories, rows: territoryIds.map((territory_id, i) => ({ territory_id, is_primary: i === 0 })), label: "territories" }]
        : []),
    ];
    for (const link of links) {
      const { error: delError } = await supabase.from(String(link.cfg.table)).delete().eq(String(link.cfg.fk), targetId);
      const { data: left } = await supabase.from(String(link.cfg.table)).select("id").eq(String(link.cfg.fk), targetId).limit(1);
      if (delError || (left ?? []).length) {
        const already = done.length ? ` Already changed: ${done.join("; ")}.` : "";
        return { content: [{ type: "text", text: `${link.label} were not changed: this user's rights do not allow it.${already}` }], isError: true };
      }
      if (link.rows.length) {
        const { error } = await supabase.from(String(link.cfg.table)).insert(link.rows.map((r) => ({ ...r, [link.cfg.fk]: targetId })));
        if (error) {
          return { content: [{ type: "text", text: `${link.label} were removed but the new ones could not be added (${error.message}). Already changed: ${[...done, `${link.label} emptied`].join("; ")}.` }], isError: true };
        }
      }
      done.push(`${link.label}: ${link.rows.length}`);
    }

    const payload = { type, id: targetId, url: entityPath(type, pickColumns(type, Object(current))), changed: done, next_steps: ["Give the user the url so they can check the page."] };
    return {
      content: [{ type: "text", text: `Updated ${type} ${targetId} (${done.join("; ")}). ${payload.url}` }],
      structuredContent: { ...payload },
    };
  },
});
