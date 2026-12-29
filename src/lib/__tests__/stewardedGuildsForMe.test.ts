import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { crossRoleCloud, stewardedIdsFrom, withoutStewardedGuilds } from "@/lib/stewardship";

// Décisions de PA, 2026-12-29 : les guildes tenues pour Pi sortent de son profil et leurs besoins lui sont proposés.
const FILE = "supabase/migrations/20270119690000_stewarded_guilds_for_me.sql";
const sql = readFileSync(FILE, "utf8");

function raw(text: string, name: string, end: string): string {
  const i = text.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  if (i < 0) throw new Error(`${name} absente`);
  return text.slice(i, text.indexOf(end, i) + end.length);
}

const MINE_OLD = "p.created_by_user_id = (SELECT uid FROM me) AS is_mine";
const MINE_NEW = `p.created_by_user_id = (SELECT uid FROM me)
             -- Guilde tenue pour Pi : ses quêtes ne sont plus « les miennes » pour l'intendant (PA, 2026-12-29).
             AND NOT public.guild_stewarded_by_me(p.guild_id) AS is_mine`;
const OPP_OLD = "      AND NOT (r.helper_type = 'profile' AND r.helper_id = r.quest_owner)\n";
const OPP_NEW = `      -- La créatrice d'une quête ne s'aide pas elle-même, sauf l'intendant d'une guilde tenue pour Pi (PA, 2026-12-29).
      AND NOT (r.helper_type = 'profile' AND r.helper_id = r.quest_owner
               AND NOT public.guild_stewarded_by(r.quest_guild_id, r.quest_owner))
`;

describe("besoins des guildes tenues pour Pi proposés à l'intendant", () => {
  it.each([
    ["explore_needs_before_demo_feve", "supabase/migrations/20270119570000_explore_needs_lighter.sql", "\n$$;", MINE_OLD, MINE_NEW],
    ["explore_needs_filtered", "supabase/migrations/20270119640000_explore_needs_filters.sql", "\n$$;", MINE_OLD, MINE_NEW],
    ["get_opportunities_before_demo_feve", "supabase/migrations/20270118220000_guild_opportunities_own_quests.sql", "$function$;", OPP_OLD, OPP_NEW],
  ])("%s ne change que la ligne de l'intendance par rapport à sa dernière version", (name, previous, end, before, after) => {
    const now = raw(sql, name, end);
    const was = raw(readFileSync(previous, "utf8"), name, end);
    expect(now).toContain(after);
    expect(now.split(after).join(before)).toBe(was);
  });

  it("le moteur ne compte plus l'intendant dans l'équipe des quêtes de sa guilde tenue pour Pi", () => {
    const engine = readFileSync("supabase/functions/opportunity-engine/index.ts", "utf8");
    expect(engine).toContain('sb.from("guild_stewardships").select("guild_id, steward_user_id")');
    expect(engine).toContain("if (steward) inside.delete(`profile:${steward}`);");
  });

  it("ne touche aucune table", () => {
    expect(sql).not.toMatch(/ALTER TABLE|CREATE (UNIQUE )?INDEX|CREATE TRIGGER|CREATE POLICY|DROP POLICY|INSERT INTO|UPDATE public\.|DELETE FROM/i);
  });
});

describe("profil sans les guildes tenues pour Pi", () => {
  it("lit les identifiants sous leurs deux formes", () => {
    expect(stewardedIdsFrom(["a", "b"])).toEqual(["a", "b"]);
    expect(stewardedIdsFrom([{ stewarded_guild_ids: "a" }])).toEqual(["a"]);
    expect(stewardedIdsFrom(null)).toEqual([]);
  });

  it("retire ces guildes des adhésions affichées", () => {
    const guilds = [{ guildId: "a" }, { guildId: "b" }, { guildId: "c" }];
    expect(withoutStewardedGuilds(guilds, ["b"])).toEqual([{ guildId: "a" }, { guildId: "c" }]);
    expect(withoutStewardedGuilds(guilds, [])).toBe(guilds);
  });

  it("le profil les retire pour tout le monde, la personne comprise, onglet Entités compris", () => {
    const page = readFileSync("src/pages/UserProfile.tsx", "utf8");
    expect(page).toContain('rpc("stewarded_guild_ids", { p_user_id: id })');
    expect(page).toContain("const ownGuilds = withoutStewardedGuilds(guilds as any[], stewardedGuildIds);");
    // L'onglet Entités lisait la liste brute : les 42 guildes restaient affichées en production le 2026-12-29.
    expect(page).toContain("<EntityGrid items={ownGuilds}");
    expect(page).not.toMatch(/EntityGrid items=\{guilds\}|\(\{guilds\.length\}\)/);
    expect(page).toContain("crossRoleCloud(crossRoleRows, stewardedGuildIds)");
  });

  it("le nuage des rôles ne compte pas ceux des guildes tenues pour Pi", () => {
    const roles = [
      { name: "Source", color: null, entity_id: "g1", entity_type: "guild" },
      { name: "source", color: null, entity_id: "g2", entity_type: "guild" },
      { name: "Source", color: null, entity_id: "c1", entity_type: "company" },
      { name: "Actif", color: "#0a0", entity_id: "g2", entity_type: "guild" },
    ];
    expect(crossRoleCloud(roles, ["g2"])).toEqual([{ name: "Source", color: null, count: 2 }]);
    expect(crossRoleCloud(roles, [])).toEqual([
      { name: "Source", color: null, count: 3 },
      { name: "Actif", color: "#0a0", count: 1 },
    ]);
  });
});
