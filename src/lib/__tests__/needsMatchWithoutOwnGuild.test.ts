import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Essai de find_needs (2026-12-29) : les besoins « proches de mes compétences et de celles de mes guildes » l'étaient
// surtout par la compétence de la guilde même qui porte le besoin, une guilde tenue pour Pi.
const FILE = "supabase/migrations/20270119720000_needs_match_without_own_guild.sql";
const ROLLBACK = "supabase/rollbacks/20270119720000_needs_match_without_own_guild.sql";
const PREVIOUS = "supabase/migrations/20270119690000_stewarded_guilds_for_me.sql";
const sql = readFileSync(FILE, "utf8");

function raw(text: string, name: string): string {
  const i = text.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  if (i < 0) throw new Error(`${name} absente`);
  return text.slice(i, text.indexOf("\n$$;", i) + 4);
}

const CHANGES: Array<[string, string]> = [
  [
    "  my_guilds AS (SELECT gm.guild_id FROM public.guild_members gm, me WHERE gm.user_id = me.uid),",
    `  -- Les guildes tenues pour Pi ne sont plus « mes guildes » : leurs compétences ne comptent pas comme les miennes (PA, 2026-12-29).
  my_guilds AS (SELECT gm.guild_id FROM public.guild_members gm, me WHERE gm.user_id = me.uid
                  AND NOT public.guild_stewarded_by(gm.guild_id, me.uid)),`,
  ],
  [
    "    SELECT c.label, c.owner_type, c.embedding::text::vector AS embedding,",
    "    SELECT c.label, c.owner_type, c.owner_id, c.embedding::text::vector AS embedding,",
  ],
  [
    "        WHERE p.embedding IS NOT NULL\n",
    `        WHERE p.embedding IS NOT NULL
          -- Une guilde ne répond pas à son propre besoin avec sa propre compétence.
          AND NOT (c.owner_type = 'guild' AND c.owner_id = p.guild_id)
`,
  ],
];

describe("besoins rapprochés sans les guildes tenues pour Pi ni la guilde du besoin", () => {
  it.each(["explore_needs_before_demo_feve", "explore_needs_filtered"])(
    "%s ne change que ces trois endroits par rapport à 20270119690000",
    (name) => {
      let now = raw(sql, name);
      for (const [before, after] of CHANGES) {
        expect(now.split(after).length - 1).toBe(1);
        now = now.split(after).join(before);
      }
      expect(now).toBe(raw(readFileSync(PREVIOUS, "utf8"), name));
    },
  );

  it("le retour en arrière remet la version de 20270119690000", () => {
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
