import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const script = readFileSync("supabase/diagnostics/2026-12-28/accueil-branches.sql", "utf8");
const body = (path: string, name: string) => {
  const s = readFileSync(path, "utf8");
  const a = s.indexOf("AS $$", s.indexOf(`FUNCTION public.${name}(`));
  return s.slice(a, s.indexOf("$$;", a));
};
const unions = (text: string) => (text.match(/\n\s*UNION ALL\s*\n/g) ?? []).length;

describe("diagnostic de l'accueil (2026-12-28)", () => {
  it("ne laisse rien derrière lui et n'écrit que dans sa table temporaire", () => {
    expect(script.trim().endsWith("ROLLBACK;")).toBe(true);
    expect(script).toContain("SET LOCAL ROLE authenticated;");
    expect(script.match(/<ID_DU_COMPTE_DE_PA>/g)?.length).toBe(2);
    const writes: string[] = [...(script.match(/\b(INSERT INTO|UPDATE|DELETE FROM)\s+(public\.)?\w+/g) ?? [])];
    expect(writes.every((w) => w.includes("diag_accueil"))).toBe(true);
  });

  it("chronomètre toutes les branches des deux fonctions telles qu'en production", () => {
    const pending = body("supabase/migrations/20270119510000_quest_returns.sql", "home_pending_actions");
    const journeys = body("supabase/migrations/20270119590000_guild_stewardship.sql", "my_journeys");
    expect((script.match(/\('a_traiter:/g) ?? []).length).toBe(unions(pending) + 1);
    // my_journeys a un UNION ALL de plus, dans « filled » (guildes et organisations), qui n'est pas un parcours.
    expect((script.match(/\('parcours:/g) ?? []).length).toBe(unions(journeys));
  });
});
