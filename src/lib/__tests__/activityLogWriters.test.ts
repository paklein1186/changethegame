import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ACTIVITY_LOG_WRITERS } from "@/lib/activityLogWriters";
import { drizzleDefinition, functionBody, latestDefinitionFile } from "@/test/migrationSource";

const FILE = "20270119660000_activity_log_writers.sql";
const sql = readFileSync(`supabase/migrations/${FILE}`, "utf8");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === "__tests__" ? [] : sources(p);
    return /\.(ts|tsx)$/.test(f) ? [p] : [];
  });
}

describe("journal d'activité écrit par la base", () => {
  it("aucun écran n'écrit directement dans activity_log (seuls les admins le peuvent)", () => {
    const offenders = sources("src").filter((p) =>
      /from\(\s*["']activity_log["']\s*\)\s*\.(insert|upsert|update)\(/.test(readFileSync(p, "utf8").replace(/\s+/g, " ")),
    );
    expect(offenders).toEqual([]);
  });

  it("chaque écriture passe par une fonction de la migration, ouverte aux comptes connectés seulement", () => {
    for (const { fn, arg } of Object.values(ACTIVITY_LOG_WRITERS)) {
      const body = functionBody(sql, fn);
      expect(body).toContain(`(${arg} uuid)`);
      expect(body).toContain("SECURITY DEFINER");
      expect(body).toContain("v_caller uuid := auth.uid()");
      expect(sql).toContain(`REVOKE ALL ON FUNCTION public.${fn}(uuid) FROM PUBLIC, anon;`);
      expect(sql).toContain(`GRANT EXECUTE ON FUNCTION public.${fn}(uuid) TO authenticated;`);
    }
  });

  it("n'expose pas le montant d'un financement dans metadata, lisible pour les interactions du Fil", () => {
    const body = functionBody(sql, "log_quest_funded");
    expect(body).toContain("jsonb_build_object('funding_id', f.id)");
    expect(body).not.toMatch(/'amount'/);
  });

  it("une distribution n'inscrit que les compensations enregistrées, jamais les montants de l'écran", () => {
    const body = functionBody(sql, "log_compensation_distribution");
    expect(body).toContain("FROM contribution_compensations cc");
    expect(body).toContain("cc.compensated_by = v_caller");
    expect(body).toContain("IF v_rows IS NULL THEN RETURN jsonb_build_object('logged', 0)");
  });

  it("répare log_subtask_completed à partir de sa dernière version, sans toucher au déclencheur", () => {
    expect(latestDefinitionFile("log_subtask_completed", FILE)).toBe(
      "supabase/migrations/20260216025722_8693971b-6034-48d8-94f8-9a2c0506b361.sql",
    );
    // Avant cette migration (inscrite par Lovable en 0234), le journal Drizzle n'en avait aucune version.
    expect(drizzleDefinition("log_subtask_completed", "0234_activity_log_writers.sql")).toBeNull();
    const body = functionBody(sql, "log_subtask_completed");
    expect(body).toContain("upper(NEW.status::text) = 'DONE'");
    expect(body).toContain("upper(coalesce(OLD.status::text, '')) <> 'DONE'");
  });

  it("ne touche ni table, ni règle, ni déclencheur, ni donnée", () => {
    expect(sql).not.toMatch(/ALTER TABLE|CREATE (UNIQUE )?INDEX|CREATE TRIGGER|DROP TRIGGER|CREATE POLICY|DROP POLICY|UPDATE public\.|DELETE FROM/i);
    expect(sql).toContain("SET LOCAL lock_timeout");
  });
});
