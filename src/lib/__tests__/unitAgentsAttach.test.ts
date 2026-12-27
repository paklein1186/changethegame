import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const SQL = readFileSync("supabase/migrations/20270119470000_unit_agents_attach_managers.sql", "utf8");

describe("rattacher un agent à un espace", () => {
  it("retire la règle qui laissait tout compte rattacher un agent", () => {
    expect(SQL).toMatch(/DROP POLICY IF EXISTS "Authenticated users can insert unit agents" ON public\.unit_agents/);
  });

  it("réserve l'ajout à ceux qui gèrent chaque type d'espace", () => {
    for (const check of ["is_guild_admin", "is_quest_admin", "is_pod_host", "is_company_admin", "is_territory_steward"]) {
      expect(SQL).toContain(`public.${check}(unit_id, (SELECT auth.uid()))`);
    }
    expect(SQL).toMatch(/ELSE false/);
    expect(SQL).toMatch(/admitted_by_user_id = \(SELECT auth\.uid\(\)\)/);
  });
});
