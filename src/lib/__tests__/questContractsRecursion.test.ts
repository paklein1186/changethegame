import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { drizzleDefinition, functionBody } from "@/test/migrationSource";

// 2026-12-29 : les règles de lecture des contrats (drizzle 0003) se citaient l'une l'autre ; toute lecture répondait
// 42P17 en production. 20270119650000 garde la même règle mais passe par des fonctions SECURITY DEFINER.
const FILE = "20270119650000_quest_contracts_recursion.sql";
const sql = readFileSync(`supabase/migrations/${FILE}`, "utf8");
const TABLES = ["quest_contracts", "contract_signatories", "contract_amendments", "amendment_votes"];

const policies = [...sql.matchAll(/CREATE POLICY "([^"]+)" ON public\.(\w+)[\s\S]*?;/g)].map((m) => ({
  name: m[1],
  table: m[2],
  text: m[0],
}));

describe("lecture des contrats de quête sans récursion", () => {
  it("remplace une règle de lecture par table, sans sous-requête sur une autre table des contrats", () => {
    expect(policies.map((p) => p.table).sort()).toEqual([...TABLES].sort());
    for (const p of policies) {
      expect(p.text).toMatch(/FOR SELECT TO authenticated/);
      for (const t of TABLES) expect(p.text, `${p.name} lit ${t} directement`).not.toMatch(new RegExp(`FROM\\s+(public\\.)?${t}\\b`));
    }
  });

  it("supprime les règles de lecture de drizzle 0003 et de mars, quel que soit l'historique", () => {
    const d0003 = readFileSync("drizzle/migrations/0003_tighten_member_economy_contract_access.sql", "utf8");
    const old = [...d0003.matchAll(/CREATE POLICY "([^"]+)" ON public\.(\w+)/g)]
      .filter((m) => TABLES.includes(m[2]))
      .map((m) => `DROP POLICY IF EXISTS "${m[1]}" ON public.${m[2]};`);
    expect(old).toHaveLength(4);
    for (const d of old) expect(sql).toContain(d);
    for (const name of ["Read contracts", "Read signatories", "Read amendments", "Read amendment votes"]) {
      expect(sql).toContain(`DROP POLICY IF EXISTS "${name}"`);
    }
  });

  it("garde is_quest_member telle que Lovable l'a appliquée (drizzle 0003)", () => {
    const applied = drizzleDefinition("is_quest_member");
    expect(applied).not.toBeNull();
    expect(functionBody(sql, "is_quest_member")).toBe(applied);
  });

  it("ne touche ni colonne, ni index, ni déclencheur, ni donnée", () => {
    expect(sql).not.toMatch(/ALTER TABLE|CREATE (UNIQUE )?INDEX|CREATE TRIGGER|INSERT INTO|UPDATE public\.|DELETE FROM/i);
    expect(sql).toContain("SET LOCAL lock_timeout");
  });
});
