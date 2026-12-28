import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { asQuestNeedRow, filteredNeedsArgs, hasExtraFilter, needsExtraFilters, splitFilterOptions } from "@/lib/needsFilters";
import { needsScope, paramsForScope } from "@/lib/needsForMe";
import { drizzleDefinition, functionBody } from "@/test/migrationSource";

const MIGRATION = readFileSync("supabase/migrations/20270119640000_explore_needs_filters.sql", "utf8");

describe("Explorer › Besoins : filtres compétence, guilde et thème", () => {
  it("lit les filtres dans l'adresse et les passe à explore_needs_filtered", () => {
    const f = needsExtraFilters(new URLSearchParams("tab=needs&skill=c1&topic=t1"));
    expect(f).toEqual({ skill: "c1", guild: "", topic: "t1" });
    expect(hasExtraFilter(f)).toBe(true);
    expect(hasExtraFilter(needsExtraFilters(new URLSearchParams("tab=needs")))).toBe(false);
    expect(filteredNeedsArgs({ p_scope: "all" }, f)).toEqual({ p_scope: "all", p_capability_id: "c1", p_guild_id: null, p_topic_id: "t1" });
    expect(asQuestNeedRow({ need_id: "n" })).toMatchObject({ need_kind: "quest", bearer_type: null });
    expect(splitFilterOptions([{ kind: "topic", id: "t", label: "Eau", need_count: 2 }, { kind: "guild", id: "g", label: "G", need_count: 1 }]).guilds)
      .toHaveLength(1);
  });

  it("un lien avec un filtre ouvre « Tous les besoins », et « Pour moi » les efface", () => {
    expect(needsScope(new URLSearchParams("guild=g1"), false)).toBe("all");
    expect(paramsForScope(new URLSearchParams("scope=all&guild=g1&topic=t"), "me").toString()).toBe("");
  });

  it("reprend explore_needs_before_demo_feve tel qu'appliqué, en n'ajoutant que des lignes", () => {
    const before = drizzleDefinition("explore_needs_before_demo_feve", "0230");
    expect(before).not.toBeNull();
    const after = functionBody(MIGRATION, "explore_needs_filtered").split("\n");
    let i = 0;
    for (const line of before!.split("\n")) {
      const wanted = line.replace("explore_needs_before_demo_feve", "explore_needs_filtered")
        .replace("  p_offset integer DEFAULT 0", "  p_offset integer DEFAULT 0,")
        .replace("    WHERE p_scope = 'all' OR (coalesce(s.sim, 0) >= 0.36 AND NOT s.is_mine)",
                 "    WHERE (p_scope = 'all' OR (coalesce(s.sim, 0) >= 0.36 AND NOT s.is_mine))");
      while (i < after.length && after[i] !== wanted) i++;
      expect(i, `ligne perdue : ${line}`).toBeLessThan(after.length);
      i++;
    }
  });

  it("garde les règles de lecture : accès par quête, démo FEVE, guildes administrées hors intendance pour Pi", () => {
    expect(MIGRATION.match(/public\.can_access_quest\(v\.id\)/g)).toHaveLength(2);
    expect(MIGRATION.match(/demo_feve_row_visible\('quest_needs'/g)).toHaveLength(2);
    expect(MIGRATION.match(/demo_feve_row_visible\('quests'/g)).toHaveLength(2);
    expect(MIGRATION).toContain("public.is_guild_admin(qg.guild_id, me.uid) AND NOT public.guild_stewarded_by_me(qg.guild_id)");
    expect(MIGRATION).toContain("SET LOCAL lock_timeout = '5s'");
    expect(MIGRATION).not.toMatch(/ALTER TABLE|CREATE TABLE|CREATE TRIGGER|CREATE INDEX|DROP FUNCTION/);
  });

  it("l'écran n'appelle la fonction filtrée que si un filtre est choisi, et retombe sur explore_open_needs sinon", () => {
    const ui = readFileSync("src/components/explore/NeedsExplore.tsx", "utf8");
    expect(ui).toMatch(/if \(filtered\) \{\s*const res = await \(supabase as any\)\.rpc\("explore_needs_filtered"/);
    expect(ui).toContain('rpc("explore_needs_filter_options")');
  });
});
