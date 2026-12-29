import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const MIGRATION = readFileSync("supabase/migrations/20270119630000_activity_log_reading.sql", "utf8");
const FIL = readFileSync("drizzle/migrations/0181_fil_stream.sql", "utf8");
const list = (sql: string, re: RegExp) => {
  const m = sql.match(re);
  expect(m, String(re)).not.toBeNull();
  return [...m![1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]).sort();
};

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return e.name === "__tests__" || e.name === "integrations" ? [] : files(p);
    return /\.(ts|tsx)$/.test(e.name) ? [p] : [];
  });

describe("journal d'activité : plus de lecture de tout par toute personne connectée", () => {
  it("n'ouvre aux autres que les interactions que le Fil montre déjà", () => {
    const fil = list(FIL, /a\.action_type IN \(([^)]*)\)\s*CROSS JOIN LATERAL public\.fil_activity_target/);
    const policy = list(MIGRATION, /OR action_type IN \(([^)]*)\)/);
    expect(policy).toEqual(fil);
    expect(MIGRATION).toContain("actor_user_id = (SELECT auth.uid())");
    expect(MIGRATION).toContain('DROP POLICY IF EXISTS "Signed-in users can read activity log"');
  });

  it("garde lisibles toutes les colonnes que le Fil lit, et seulement elles, sans target_name", () => {
    const grant = MIGRATION.match(/GRANT SELECT \(([^)]*)\) ON public\.activity_log TO authenticated/);
    expect(grant).not.toBeNull();
    const cols = grant![1].split(",").map((c) => c.trim());
    expect(cols).not.toContain("target_name");
    const used = new Set([...FIL.matchAll(/\b[ab]\.(id|actor_user_id|action_type|target_type|target_id|target_name|metadata|created_at)\b/g)].map((m) => m[1]));
    for (const c of used) expect(cols, c).toContain(c);
    expect(MIGRATION).toContain("REVOKE SELECT ON public.activity_log FROM anon, authenticated;");
  });

  it("aucun écran ne lit plus le journal en entier ni son extrait ; l'historique passe par my_activity_history", () => {
    for (const f of files("src")) {
      const s = readFileSync(f, "utf8");
      for (const m of s.matchAll(/from\("activity_log"\)\s*(?:\/\/[^\n]*\s*)*\.select\(("[^"]*")\)/g)) {
        expect(m[1], f).not.toMatch(/\*|target_name/);
      }
    }
    expect(readFileSync("src/components/ActivityHistoryTab.tsx", "utf8")).toContain('rpc("my_activity_history"');
    expect(MIGRATION).toMatch(/my_activity_history[\s\S]*SECURITY DEFINER[\s\S]*WHERE a\.actor_user_id = auth\.uid\(\)/);
  });

  it("ne touche ni colonne, ni index, ni donnée, et borne le verrou", () => {
    expect(MIGRATION).toContain("SET LOCAL lock_timeout = '5s'");
    expect(MIGRATION).not.toMatch(/ALTER TABLE|CREATE INDEX|CREATE TRIGGER|\bUPDATE\b|\bDELETE FROM\b/);
  });
});
