import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { compensationEntries, compensationRequestKey } from "@/lib/questCompensation";
import { functionBody } from "@/test/migrationSource";

const FILE = "20270119670000_quest_compensation_server.sql";
const sql = readFileSync(`supabase/migrations/${FILE}`, "utf8");
const body = functionBody(sql, "record_quest_compensation");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === "__tests__" ? [] : sources(p);
    return /\.(ts|tsx)$/.test(f) ? [p] : [];
  });
}

describe("montants envoyés à la base", () => {
  it("arrondit au centime, regroupe par personne et écarte les montants nuls", () => {
    expect(
      compensationEntries([
        { user_id: "a", distribution: 10.004 },
        { user_id: "b", distribution: 0 },
        { user_id: "a", distribution: 5.1 },
        { user_id: "c", distribution: 33.335 },
      ]),
    ).toEqual([
      { user_id: "a", amount: 15.1 },
      { user_id: "c", amount: 33.34 },
    ]);
  });

  it("garde la même clé de demande quel que soit l'ordre, et la change avec le mode ou un montant", () => {
    const e1 = [{ user_id: "a", amount: 1 }, { user_id: "b", amount: 2 }];
    const e2 = [{ user_id: "b", amount: 2 }, { user_id: "a", amount: 1 }];
    expect(compensationRequestKey(e1, "coins", "EUR")).toBe(compensationRequestKey(e2, "coins", "EUR"));
    expect(compensationRequestKey(e1, "fiat", "EUR")).not.toBe(compensationRequestKey(e1, "coins", "EUR"));
    expect(compensationRequestKey([{ user_id: "a", amount: 1.5 }, e1[1]], "coins", "EUR")).not.toBe(
      compensationRequestKey(e1, "coins", "EUR"),
    );
  });
});

describe("compensations inscrites par la base", () => {
  it("aucun écran n'écrit directement les compensations ni le suivi des contributions", () => {
    const offenders = sources("src").filter((p) => {
      const s = readFileSync(p, "utf8").replace(/\s+/g, " ");
      return (
        /from\(\s*["']contribution_compensations["'][^)]*\)\s*\.(insert|upsert|update)\(/.test(s) ||
        /\.update\(\s*\{[^}]*coins_compensated/.test(s)
      );
    });
    expect(offenders).toEqual([]);
  });

  it("réservée aux responsables de la quête, une fois par demande, sans dépasser ce qui reste", () => {
    expect(body).toContain("SECURITY DEFINER");
    expect(body).toContain("public.is_quest_admin(p_quest_id, v_caller) OR public.is_platform_superadmin(v_caller)");
    expect(body).toContain("ON CONFLICT (request_id) DO NOTHING");
    expect(body).toContain("IF v_amount > v_remaining + 0.005 THEN");
    expect(body).toContain("FOR UPDATE");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.record_quest_compensation(uuid, jsonb, text, text, text, uuid) FROM PUBLIC, anon;");
  });

  it("rattache chaque compensation à une contribution et met son suivi à jour dans la même transaction", () => {
    expect(body).toMatch(/VALUES \(v_log\.id, p_quest_id, v_user,/);
    expect(body).toContain("SET coins_compensated = v_log.done + v_apply");
    expect(body).toContain("'ocu_distribution'");
  });

  it("ferme l'écriture directe sans toucher aux tables existantes", () => {
    expect(sql).toContain('DROP POLICY IF EXISTS "Users can insert compensations" ON public.contribution_compensations;');
    expect(sql).toContain('DROP POLICY IF EXISTS "Users can update their own compensations" ON public.contribution_compensations;');
    expect(sql).not.toMatch(/CREATE POLICY|ALTER TABLE public\.(?!quest_compensation_requests)|CREATE TRIGGER|REFERENCES/);
    expect(sql).toContain("SET LOCAL lock_timeout");
    // Aucune autre règle d'écriture sur contribution_compensations dans l'historique de Lovable.
    for (const f of readdirSync("drizzle/migrations").filter((x) => x.endsWith(".sql"))) {
      const d = readFileSync(`drizzle/migrations/${f}`, "utf8");
      expect(d, f).not.toMatch(/ON public\.contribution_compensations FOR (INSERT|UPDATE|ALL)/);
    }
  });
});
