import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const engine = readFileSync("supabase/functions/opportunity-engine/index.ts", "utf8");
const migration = readFileSync("supabase/migrations/20270119610000_match_capabilities_for_need.sql", "utf8");

describe("moteur d'opportunités : lecture des besoins", () => {
  it("ne lit plus les vecteurs des besoins en masse", () => {
    const reads: string[] = [...(engine.match(/from\("opportunity_needs"\)\.select\("[^"]*"\)/g) ?? [])];
    expect(reads.length).toBeGreaterThan(0);
    // Seule lecture d'un vecteur restante : celle d'un besoin seul, sur l'ancien chemin.
    expect(reads.filter((r) => r.includes("embedding"))).toEqual(['from("opportunity_needs").select("embedding")']);
    expect(engine).toContain('.is("embedding", null)');
  });

  it("cherche les compétences proches sans renvoyer le vecteur, et garde l'ancien chemin sans la migration", () => {
    expect(engine).toContain('sb.rpc("match_capabilities_for_need", { p_need_id: needId, p_count: 15 })');
    expect(engine).toContain("isMissingFunction(res.error)");
    expect(engine).not.toContain("p_embedding: need.embedding");
  });

  it("rapproche d'abord les besoins les moins récemment rapprochés", () => {
    expect(engine).toContain('.order("matched_at", { ascending: true, nullsFirst: true })');
  });

  it("ajoute une fonction réservée au service, sans toucher de table", () => {
    expect(migration).toContain("SET LOCAL lock_timeout = '5s'");
    expect(migration).not.toMatch(/ALTER TABLE|CREATE TABLE|CREATE INDEX|CREATE TRIGGER/i);
    expect(migration).toContain("FROM PUBLIC, anon, authenticated");
    expect(migration).toContain("TO service_role");
    expect(readFileSync("supabase/rollbacks/20270119610000_match_capabilities_for_need.sql", "utf8")).toContain("DROP FUNCTION IF EXISTS public.match_capabilities_for_need(uuid, integer)");
  });
});
