import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Décision de PA (2026-12-29) : dans les classements personnels de besoins, 2 besoins par quête au plus.
const FILE = "supabase/migrations/20270119730000_needs_two_per_quest.sql";
const ROLLBACK = "supabase/rollbacks/20270119730000_needs_two_per_quest.sql";
const PREVIOUS = "supabase/migrations/20270119720000_needs_match_without_own_guild.sql";
const sql = readFileSync(FILE, "utf8");

function raw(text: string, name: string): string {
  const i = text.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  if (i < 0) throw new Error(`${name} absente`);
  return text.slice(i, text.indexOf("\n$$;", i) + 4);
}

const BEFORE = "    FROM kept k\n";
const AFTER = `    -- « Pour moi » et « moi et mes guildes » : 2 besoins par quête au plus, les plus proches (PA, 2026-12-29).
    FROM (SELECT kk.*, row_number() OVER (PARTITION BY kk.quest_id ORDER BY kk.sim DESC NULLS LAST, kk.created_at DESC) AS rank_in_quest
          FROM kept kk) k
    WHERE p_scope = 'all' OR k.rank_in_quest <= 2
`;

describe("2 besoins par quête dans les classements personnels", () => {
  it.each(["explore_needs_before_demo_feve", "explore_needs_filtered"])(
    "%s ne change que la sélection de la page par rapport à 20270119720000",
    (name) => {
      const now = raw(sql, name);
      expect(now.split(AFTER).length - 1).toBe(1);
      expect(now.split(AFTER).join(BEFORE)).toBe(raw(readFileSync(PREVIOUS, "utf8"), name));
    },
  );

  it("laisse entière la liste de tous les besoins", () => {
    expect(AFTER).toContain("p_scope = 'all' OR");
  });

  it("le retour en arrière remet la version de 20270119720000", () => {
    const rollback = readFileSync(ROLLBACK, "utf8");
    for (const name of ["explore_needs_before_demo_feve", "explore_needs_filtered"]) {
      expect(raw(rollback, name)).toBe(raw(readFileSync(PREVIOUS, "utf8"), name));
    }
  });

  it("garde les droits d'exécution et ne touche aucune table", () => {
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.explore_needs_before_demo_feve(text, uuid, text, text, integer, integer) TO anon, authenticated;");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.explore_needs_filtered(text, uuid, text, text, integer, integer, uuid, uuid, uuid) TO anon, authenticated;");
    expect(sql).not.toMatch(/ALTER TABLE|CREATE (UNIQUE )?INDEX|CREATE TRIGGER|CREATE POLICY|DROP POLICY|INSERT INTO|UPDATE public\.|DELETE FROM/i);
  });
});
