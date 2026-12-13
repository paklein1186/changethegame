import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";
import { watchPrompt } from "../../assistantWatch";

const SITE = "https://changethegame.xyz";
// esbuild efface les annotations : valeurs par défaut typées pour les aides.
const ANY = (): any => JSON.parse("null");

export default defineTool({
  name: "get_watch",
  title: "Read a watch and what is already on changethegame",
  description:
    "Without watch_id: list the user's watches. With watch_id: everything a watch run needs — the guild and quests followed, the sources and what else the user allowed the assistant to read, what is already on changethegame (open needs, resources, recent news, linked actors, the guild's quests), what was already proposed in the last 90 days (do not propose it again), the user's auto-publish settings and the date of the last run (look only at what is newer). Call it at the start of every watch run.",
  inputSchema: {
    watch_id: z.string().uuid().optional(),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ watch_id }, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const client = supabaseForToken(ctx.getToken() ?? "");
    if (!watch_id) {
      const { data, error } = await client.from("assistant_watches")
        .select("id, label, cadence, active, last_run_at, guild_id, quest_ids").eq("user_id", userId).order("created_at");
      if (error) return { content: [{ type: "text", text: error.message }], isError: true };
      const watches = Array.from(Object(data ?? []), (row) => Object(row));
      const payload = { watches, review_url: `${SITE}/work?tab=assistant` };
      return { content: [{ type: "text", text: watches.length ? JSON.stringify(payload, null, 2) : "No watch yet: offer set_watch once the user's network or projects are on changethegame." }], structuredContent: { ...payload } };
    }
    const { data: w, error } = await client.from("assistant_watches").select("*").eq("id", watch_id).eq("user_id", userId).maybeSingle();
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    if (!w) return { content: [{ type: "text", text: "Watch not found." }], isError: true };
    const watch = Object(w);
    const questIds = Array.from(Object(Array.isArray(watch.quest_ids) ? watch.quest_ids : []), (x) => String(x));

    let guild = null;
    if (watch.guild_id) {
      const { data: g } = await client.from("guilds").select("id, name, website_url").eq("id", watch.guild_id).maybeSingle();
      const { data: gq } = await client.from("quests").select("id, title, status")
        .eq("guild_id", watch.guild_id).eq("is_deleted", false).order("created_at", { ascending: false }).limit(60);
      const { data: gl } = await client.from("guild_entity_links").select("entity_type, entity_id, link_type, status")
        .eq("guild_id", watch.guild_id).is("quest_id", null).limit(100);
      guild = { ...Object(g ?? {}), url: `${SITE}/guilds/${watch.guild_id}`, quests: Array.from(Object(gq ?? []), (r) => Object(r)), network: Array.from(Object(gl ?? []), (r) => Object(r)) };
    }

    const quests = [];
    if (questIds.length) {
      const { data: qs } = await client.from("quests").select("id, title, status").in("id", questIds);
      const { data: needs } = await client.from("quest_needs").select("quest_id, title, category, status").in("quest_id", questIds).limit(300);
      const { data: res } = await client.from("quest_resources").select("quest_id, title, kind").in("quest_id", questIds).limit(300);
      const { data: ups } = await client.from("quest_updates").select("quest_id, title, created_at")
        .in("quest_id", questIds).eq("is_deleted", false).order("created_at", { ascending: false }).limit(100);
      const { data: links } = await client.from("guild_entity_links").select("quest_id, entity_type, entity_id, link_type, status")
        .in("quest_id", questIds).limit(200);
      for (const q of Array.from(Object(qs ?? []), (r) => Object(r))) {
        const mine = (rows = ANY()) => Array.from(Object(rows ?? []), (r) => Object(r)).filter((r) => r.quest_id === q.id);
        quests.push({
          id: q.id, title: q.title, status: q.status, url: `${SITE}/quests/${q.id}`,
          needs: mine(needs), resources: mine(res), recent_news: mine(ups).slice(0, 10), actors: mine(links),
        });
      }
    }

    // Les noms des acteurs déjà reliés, pour ne pas les reproposer.
    const ids = { GUILD: new Set<string>(), COMPANY: new Set<string>() };
    for (const l of [...(guild?.network ?? []), ...quests.flatMap((q) => q.actors)]) {
      if (l.entity_type === "GUILD") ids.GUILD.add(l.entity_id);
      if (l.entity_type === "COMPANY") ids.COMPANY.add(l.entity_id);
    }
    const names = new Map<string, string>();
    if (ids.GUILD.size) {
      const { data } = await client.from("guilds").select("id, name").in("id", [...ids.GUILD]);
      for (const r of Array.from(Object(data ?? []), (x) => Object(x))) names.set(r.id, r.name);
    }
    if (ids.COMPANY.size) {
      const { data } = await client.from("companies").select("id, name").in("id", [...ids.COMPANY]);
      for (const r of Array.from(Object(data ?? []), (x) => Object(x))) names.set(r.id, r.name);
    }
    const named = (l = ANY()) => ({ name: names.get(l.entity_id) ?? null, entity_type: l.entity_type, entity_id: l.entity_id, role: l.link_type, status: l.status });
    if (guild) guild.network = guild.network.map(named);
    for (const q of quests) q.actors = q.actors.map(named);

    const since = new Date(Date.now() - 90 * 86400000).toISOString();
    let proposals = client.from("assistant_proposals").select("kind, payload, status, created_at, quest_id, guild_id")
      .eq("user_id", userId).gte("created_at", since).order("created_at", { ascending: false }).limit(300);
    const targets = [...questIds.map((id) => `quest_id.eq.${id}`), ...(watch.guild_id ? [`guild_id.eq.${watch.guild_id}`] : [])];
    if (targets.length) proposals = proposals.or(targets.join(","));
    const { data: props } = await proposals;
    const already_proposed = Array.from(Object(props ?? []), (r) => Object(r)).map((p) => ({
      kind: p.kind, title: Object(p.payload).title, status: p.status, quest_id: p.quest_id, guild_id: p.guild_id,
    }));
    const { data: settings } = await client.from("assistant_settings").select("auto_kinds, auto_internal").eq("user_id", userId).maybeSingle();

    const payload = {
      watch: {
        id: watch.id, label: watch.label, cadence: watch.cadence, active: watch.active,
        sources: watch.sources, other_sources_allowed: watch.other_sources,
        last_run_at: watch.last_run_at, last_run_note: watch.last_run_note,
      },
      look_only_after: watch.last_run_at ?? watch.created_at,
      guild, quests, already_proposed,
      auto_publish: { kinds: Object(settings ?? {}).auto_kinds ?? [], internal_sources_too: Object(settings ?? {}).auto_internal === true },
      prompt: watchPrompt(watch),
      review_url: `${SITE}/work?tab=assistant`,
    };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: { ...payload } };
  },
});
