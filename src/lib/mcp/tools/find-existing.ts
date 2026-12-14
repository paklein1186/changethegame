import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForToken } from "../supabase";

export default defineTool({
  name: "find_existing",
  title: "Find what already exists",
  description:
    "Before preparing an integration dossier, check whether the network already has a guild on changethegame (same name or website, or a close name), whether it already exists as an organisation (a bank, a foundation, a company), whether its projects already exist as quests or guilds (same name), whether the outside actors of its projects (funders, partners) are already on changethegame, and find its territory by official code or name. Reuse what exists rather than duplicating it.",
  inputSchema: {
    name: z.string().trim().min(2).max(200).describe("The network or organisation name."),
    website: z.string().trim().max(300).optional().describe("Its website, if known."),
    territory_name: z.string().trim().max(120).optional().describe("Where it works: a commune, province, region or country."),
    territory_code: z.string().trim().max(20).optional().describe("Official code if known, e.g. BE-WNA, FR-BFC, FR:89206."),
    projects: z.array(z.string().trim().min(2).max(200)).max(50).optional().describe("Titles of the network's projects, to check whether they already exist as quests or guilds."),
    actors: z.array(z.string().trim().min(2).max(200)).max(49).optional().describe("Names of the outside actors of its projects (funders such as an ethical bank, partners, sponsors), to check whether they already have a page."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ name, website, territory_name, territory_code, projects, actors }, ctx) => {
    if (!ctx.getUserId()) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const supabase = supabaseForToken(ctx.getToken() ?? "");

    const { data: guilds, error } = await supabase.rpc("find_integration_matches", { p_name: name, p_website: website ?? null });
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };

    // Les annotations disparaissent à l'empaquetage : les tableaux prennent leur type des réponses.
    const code = (territory_code ?? "").trim().toUpperCase();
    const place = (territory_name ?? "").trim();
    const byCode = code
      ? (await supabase.from("territories").select("id, name, level, official_code").eq("official_code", code).eq("is_deleted", false).limit(1)).data ?? []
      : [];
    const territories = byCode.length || !place
      ? byCode
      : (await supabase.from("territories").select("id, name, level, official_code")
        .ilike("name", place.replace(/[\\%_]/g, (c) => `\\${c}`)).eq("is_deleted", false).limit(5)).data ?? [];

    const titles = projects ?? [];
    const found = titles.length
      ? (await supabase.rpc("find_integration_project_matches", { p_titles: titles })).data ?? []
      : [];

    // Acteurs et organisation de même nom (le dernier nom envoyé est celui du réseau lui-même).
    const actorNames = [...(actors ?? []), name];
    const actorRows = Array.from(Object((await supabase.rpc("find_integration_actor_matches", { p_names: actorNames })).data ?? []), (row) => Object(row));
    const ownIdx = actorNames.length - 1;

    const payload = {
      guilds: (guilds ?? []).map((g: any) => ({
        id: g.id, name: g.name, website: g.website_url, town: g.town,
        same: g.same, you_administer_it: g.i_am_admin, imported_page_to_claim: g.claimable,
      })),
      organisations: actorRows.filter((m) => m.idx === ownIdx && m.entity_type === "COMPANY")
        .map((m) => ({ id: m.id, name: m.name, you_administer_it: m.i_am_admin })),
      existing_actors: actorRows.filter((m) => m.idx !== ownIdx).map((m) => ({
        actor: actorNames[m.idx], kind: m.entity_type === "COMPANY" ? "organisation" : "guild", id: m.id, name: m.name,
      })),
      territories,
      // Object() garde un type lisible une fois les annotations effacées par l'empaquetage.
      existing_projects: Array.from(Object(found), (row) => Object(row)).map((m) => ({
        project: titles[m.idx], kind: m.kind, id: m.id, name: m.name, status: m.status, you_administer_it: m.i_am_admin,
      })),
      next_steps: ["propose_integration saves the dossier as a draft; the user reviews it at the address it returns before anything is created."],
      projects_advice: "A project listed in existing_projects is linked to it on the review page rather than created again: keep its exact title in the dossier. A quest is a precise mission with an `objectif`; a place or an ongoing activity is `forme: lieu` or `collectif`, not a quest.",
      actors_advice: "Put funders, partners and sponsors in `acteurs` with the exact name found here: existing ones are linked to the quests they support once they agree; for the others, the user creates their page (awaiting the organisation's claim) when validating the dossier. A bank, a foundation or a company carrying the dossier is `porteur: organisation`, never a guild.",
      advice: (guilds ?? []).some((g: any) => g.same)
        ? "A guild with this name or website exists: use its exact name in the dossier; the review page will link to it instead of creating a new one."
        : "No guild with this name or website: the review page will create one. Close names are listed in case one of them is the same network.",
    };
    return {
      content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
      structuredContent: { ...payload },
    };
  },
});
