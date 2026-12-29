import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { subtaskContributionRow } from "@/lib/subtaskContribution";
import { contributionRow } from "@/lib/mcp/myWork";
import { functionBody } from "@/test/migrationSource";

// 2026-12-29 (décision de PA) : la personne qui contribue ne se vérifie plus elle-même et ne change plus sa valeur.
const FILE = "20270119680000_contribution_logs_guard.sql";
const sql = readFileSync(`supabase/migrations/${FILE}`, "utf8");
const granted = (() => {
  const m = /GRANT INSERT \(([^)]+)\)\s+ON public\.contribution_logs TO authenticated;/.exec(sql);
  if (!m) throw new Error("GRANT INSERT absent");
  return new Set(m[1].split(",").map((c) => c.trim()));
})();
const RESERVED = ["status", "verified_by_user_id", "verified_at", "fmv_value", "coins_compensated", "compensation_status",
  "review_votes_count", "review_quorum", "credits_earned", "xp_earned", "ctg_emitted", "impact_signal", "trust_signal"];

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === "__tests__" || f === "node_modules" ? [] : sources(p);
    return /\.(ts|tsx)$/.test(f) ? [p] : [];
  });
}

/** Les clés de premier niveau de chaque objet inséré dans contribution_logs par un écran. */
function insertedKeys(file: string): string[][] {
  const s = readFileSync(file, "utf8");
  const out: string[][] = [];
  const re = /from\(\s*["']contribution_logs["'](?:\s+as\s+any)?\s*\)\s*\.insert\(\s*\{/g;
  for (const m of s.matchAll(re)) {
    let depth = 0;
    let body = "";
    for (let i = m.index! + m[0].length - 1; i < s.length; i++) {
      const ch = s[i];
      if (ch === "{") depth++;
      if (ch === "}") depth--;
      if (depth === 1 || (depth === 0 && ch === "}")) body += ch;
      else if (depth > 1 && ch === "\n") body += "\n";
      if (depth === 0) break;
    }
    out.push([...body.matchAll(/^\s*(\w+)\s*:/gm)].map((k) => k[1]));
  }
  return out;
}

describe("contributions : écritures directes limitées", () => {
  it("retire UPDATE aux comptes et n'accorde INSERT que sur des colonnes non réservées", () => {
    expect(sql).toContain("REVOKE INSERT, UPDATE ON public.contribution_logs FROM anon, authenticated;");
    expect(sql).not.toMatch(/GRANT (ALL|UPDATE)[^;]*contribution_logs/);
    for (const c of RESERVED) expect(granted.has(c), c).toBe(false);
  });

  it("aucun écran ni outil ne modifie une contribution directement", () => {
    const files = [...sources("src"), ...sources("supabase/functions")];
    const offenders = files.filter((p) =>
      /from\(\s*["']contribution_logs["'](\s+as\s+any)?\s*\)\s*\.(update|upsert)\(/.test(readFileSync(p, "utf8").replace(/\s+/g, " ")),
    );
    expect(offenders).toEqual([]);
  });

  it("chaque insertion depuis le navigateur n'envoie que des colonnes accordées", () => {
    const files = sources("src").filter((p) => readFileSync(p, "utf8").includes("contribution_logs"));
    const payloads = files.flatMap((f) => insertedKeys(f).map((keys) => ({ f, keys })));
    expect(payloads.length).toBeGreaterThan(0);
    for (const { f, keys } of payloads) {
      for (const k of keys) expect(granted.has(k), `${f} envoie ${k}`).toBe(true);
    }
    const rows = [
      subtaskContributionRow({ id: "s", title: "t", quest_id: "q", contribution_weight: 2 } as never, "u", null),
      contributionRow({ id: "s", title: "t", quest_id: "q", contribution_weight: 2 }, "u", null),
    ];
    for (const row of rows) for (const k of Object.keys(row)) expect(granted.has(k), k).toBe(true);
  });
});

describe("contributions : écritures légitimes par la base", () => {
  it("verify_contribution : un responsable, jamais la personne elle-même", () => {
    const body = functionBody(sql, "verify_contribution");
    expect(body).toContain("IF c.user_id = v_caller OR NOT (");
    expect(body).toContain("public.is_quest_admin(c.quest_id, v_caller)");
    expect(body).toContain("verified_by_user_id = v_caller");
  });

  it("apply_contribution_review : seules les approbations des autres membres comptent pour le quorum", () => {
    const body = functionBody(sql, "apply_contribution_review");
    expect(body).toContain("c.user_id = v_caller OR NOT public.is_quest_member(c.quest_id, v_caller)");
    expect(body).toContain("v.reviewer_user_id <> c.user_id");
    expect(body).toContain("public.is_quest_member(c.quest_id, v.reviewer_user_id)");
    expect(body).toContain("v_approvals >= v_quorum");
    expect(body).toContain("v_vote = 'dispute' AND c.status IN ('logged', 'pending')");
  });

  it("submit_quest_contribution : au nom de l'appelant, en attente, dans une quête qui accepte ses écritures", () => {
    const body = functionBody(sql, "submit_quest_contribution");
    expect(body).toContain("public.quest_accepts_writes(r.quest_id, v_caller)");
    expect(body).toMatch(/VALUES \(v_caller, r\.quest_id/);
    expect(body).toContain("'pending')");
  });

  it("ne prend aucun verrou sur contribution_logs (droits et fonctions seulement)", () => {
    expect(sql).not.toMatch(/ALTER TABLE|CREATE (UNIQUE )?INDEX|CREATE TRIGGER|DROP TRIGGER|CREATE POLICY|DROP POLICY/i);
    for (const fn of ["verify_contribution(uuid)", "apply_contribution_review(uuid)", "submit_quest_contribution(jsonb)"]) {
      expect(sql).toContain(`REVOKE ALL ON FUNCTION public.${fn} FROM PUBLIC, anon;`);
      expect(sql).toContain(`GRANT EXECUTE ON FUNCTION public.${fn} TO authenticated;`);
    }
  });
});
