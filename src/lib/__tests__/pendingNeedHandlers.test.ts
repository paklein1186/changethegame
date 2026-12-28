import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";
import { PENDING_ORDER, pendingHref } from "@/lib/pendingActions";
import { PENDING_LABELS } from "@/lib/mcp/awaiting";
import { drizzleDefinition, functionBody, latestDefinitionFile } from "@/test/migrationSource";

const FILE = "20270119620000_pending_need_handlers.sql";
const migration = readFileSync(`supabase/migrations/${FILE}`, "utf8");
const rollback = readFileSync(`supabase/rollbacks/${FILE}`, "utf8");
const kinds = (sql: string) => {
  const body = functionBody(sql, "home_pending_actions");
  return new Set([...body.matchAll(/SELECT '([a-z_]+)'(?:::text AS kind)?,/g)].map((m) => m[1]));
};

describe("« À traiter » : demandes de prise en charge d'un besoin", () => {
  it("mène au besoin, sur la page de la quête, où la personne accepte ou refuse", () => {
    expect(pendingHref({ kind: "need_handler", context_type: "QUEST", context_id: "q", context_name: "Jardin", total: 2, first_id: "n1" }))
      .toBe("/quests/q#need-n1");
    expect(PENDING_ORDER).toContain("need_handler");
    expect(PENDING_LABELS.need_handler).toMatch(/take charge/);
    for (const d of [fr, en] as Record<string, any>[]) {
      expect(d.homePending.kinds.need_handler_one).toContain("{{count}}");
      expect(d.homePending.kinds.need_handler_other).toContain("{{count}}");
      expect(d.homePending.actions.need_handler).toBeTruthy();
    }
  });

  it("reprend la fonction de sa dernière version, telle qu'appliquée, en n'ajoutant que des lignes", () => {
    expect(latestDefinitionFile("home_pending_actions", FILE)).toBe("supabase/migrations/20270119510000_quest_returns.sql");
    const before = functionBody(readFileSync("supabase/migrations/20270119510000_quest_returns.sql", "utf8"), "home_pending_actions");
    expect(before).toBe(drizzleDefinition("home_pending_actions", "0228"));
    const after = functionBody(migration, "home_pending_actions").split("\n");
    let i = 0;
    for (const line of before.split("\n")) {
      while (i < after.length && after[i] !== line) i++;
      expect(i, `ligne perdue : ${line}`).toBeLessThan(after.length);
      i++;
    }
    expect(functionBody(rollback, "home_pending_actions")).toBe(before);
  });

  it("n'écarte aucune sorte qu'une version précédente avait (le reste du séquestre avait disparu en 20270119330000)", () => {
    const latest = kinds(migration);
    for (const f of readdirSync("supabase/migrations").filter((x) => x < FILE).sort()) {
      const sql = readFileSync(`supabase/migrations/${f}`, "utf8");
      if (!/FUNCTION public\.home_pending_actions\(/.test(sql)) continue;
      for (const k of kinds(sql)) expect(latest.has(k), `${k} (de ${f})`).toBe(true);
    }
    for (const k of latest) expect(PENDING_ORDER, k).toContain(k);
  });

  it("ne montre la demande qu'à la personne sollicitée ou aux admins de la guilde sollicitée, sans verrou", () => {
    expect(migration).toContain("(h.handler_type = 'user' AND h.handler_id = me.uid)");
    expect(migration).toContain("(h.handler_type = 'guild' AND public.is_guild_admin(h.handler_id, me.uid))");
    expect(migration).toContain("SET LOCAL lock_timeout = '5s'");
    expect(migration).not.toMatch(/ALTER TABLE|CREATE TABLE|CREATE TRIGGER|CREATE INDEX/i);
    expect(migration).toContain("GRANT EXECUTE ON FUNCTION public.home_pending_actions() TO authenticated;");
  });
});
