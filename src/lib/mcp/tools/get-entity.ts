import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { entityColumns, entityPath, pickColumns, specOf } from "../entityProfiles";

export default defineTool({
  name: "get_entity",
  title: "Read an entity's public profile",
  description:
    "Read the public profile of an organisation, guild, quest, territory, course, quest need or person, as the signed-in user may see it, with the fields `update_entity` can change. For `profile`, omit `id` to read the user's own profile.",
  inputSchema: {
    type: z.enum(["organisation", "guild", "quest", "territory", "course", "need", "profile"]).describe("Kind of entity."),
    id: z.string().uuid().optional().describe("Entity id (from list_my_entities, find_existing or search). Optional for `profile`."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ type, id }, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const spec = specOf(type);
    const targetId = id ?? (type === "profile" ? userId : null);
    if (!targetId) return { content: [{ type: "text", text: "An id is required for this type." }], isError: true };
    const supabase = supabaseForToken(ctx.getToken() ?? "");

    const { data: row, error } = await supabase.from(String(spec.table)).select(entityColumns(type)).eq(String(spec.idColumn), targetId).maybeSingle();
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    if (!row) return { content: [{ type: "text", text: `No ${type} ${targetId} visible to this user.` }], isError: true };
    const record = pickColumns(type, Object(row));

    const [topics, territories] = await Promise.all([
      spec.topics
        ? supabase.from(String(spec.topics.table)).select("topic_id, topics(name)").eq(String(spec.topics.fk), targetId)
        : Promise.resolve({ data: null }),
      spec.territories
        ? supabase.from(String(spec.territories.table)).select("territory_id, territories(name)").eq(String(spec.territories.fk), targetId)
        : Promise.resolve({ data: null }),
    ]);

    const payload = {
      type,
      id: targetId,
      url: entityPath(type, record),
      editable_fields: spec.fields,
      next_steps: ["update_entity changes the editable fields, topics and territories; tell the user what you changed and give them the url."],
      // Object() : même ligne, typée assez souplement pour le résultat JSON du SDK 3.
      profile: Object(record),
      // Object() : la relation embarquée est typée comme une liste par supabase-js, c'est une ligne.
      topics: spec.topics ? (topics.data ?? []).map((t: { topics?: unknown }) => Object(t.topics).name ?? null).filter(Boolean) : undefined,
      territories: spec.territories
        ? (territories.data ?? []).map((t: { territory_id?: unknown; territories?: unknown }) => ({ id: Object(t).territory_id, name: Object(t.territories).name ?? null }))
        : undefined,
    };
    return {
      content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
      structuredContent: { ...payload },
    };
  },
});
