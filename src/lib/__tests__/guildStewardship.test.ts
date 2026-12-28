import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import fr from "@/i18n/fr.json";
import { drizzleDefinition, functionBody, latestDefinitionFile } from "@/test/migrationSource";
import en from "@/i18n/en.json";
import { parseDossier, INTEGRATION_GUIDE } from "@/lib/integration/format";
import {
  holdGuildForPi, STEWARDSHIP_ERRORS, stewardshipChanges, stewardshipErrorKey, stewardshipState, type StewardableGuild,
} from "@/lib/guildStewardship";

const g = (id: string, over: Partial<StewardableGuild> = {}): StewardableGuild => ({
  guild_id: id, name: id, logo_url: null, stewarded: false, claimable_elsewhere: false, paid: false,
  members: 1, quests: 0, open_needs: 0, pending_claims: 0, created_at: "2026-12-01", ...over,
});

describe("fiches tenues pour Pi", () => {
  it("range chaque guilde : tenue, à moi, payée, déjà à revendiquer", () => {
    expect(stewardshipState(g("a"))).toBe("mine");
    expect(stewardshipState(g("a", { stewarded: true, paid: true }))).toBe("stewarded");
    expect(stewardshipState(g("a", { paid: true }))).toBe("paid");
    expect(stewardshipState(g("a", { claimable_elsewhere: true }))).toBe("claimable_elsewhere");
  });

  it("ne passe à Pi que les miennes cochées, et ne rend que les tenues décochées sans demande en attente", () => {
    const list = [g("mine"), g("paid", { paid: true }), g("held", { stewarded: true }),
      g("asked", { stewarded: true, pending_claims: 1 }), g("import", { claimable_elsewhere: true })];
    const wanted = new Set(["mine", "paid", "import"]);
    expect(stewardshipChanges(list, wanted)).toEqual({ release: ["mine"], restore: ["held"] });
    expect(stewardshipChanges(list, new Set(["held", "asked"]))).toEqual({ release: [], restore: [] });
  });

  it("lit les refus de la base", () => {
    expect(stewardshipErrorKey("stewardship.paid_members")).toBe("paid_members");
    expect(stewardshipErrorKey("autre")).toBeNull();
  });
});

describe("migration de l'intendance", () => {
  const read = (p: string) => readFileSync(p, "utf8");
  const SQL = read("supabase/migrations/20270119590000_guild_stewardship.sql");
  const ROLLBACK = read("supabase/rollbacks/20270119590000_guild_stewardship.sql");
  const fn = (sql: string, name: string) => {
    const start = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
    expect(start, name).toBeGreaterThan(-1);
    return sql.slice(start, sql.indexOf("$$;", start));
  };
  const BEFORE: Record<string, string> = {
    my_active_quests: "supabase/migrations/20270113140000_quest_visits.sql",
    my_guilds_activity: "supabase/migrations/20270112150000_home_quests_guilds.sql",
    my_journeys: "supabase/migrations/20270116190000_journey_step_skips.sql",
    decide_guild_claim: "supabase/migrations/20261206120000_imported_place_claims.sql",
  };

  // Ce qu'a appliqué Lovable, quand le dépôt en diffère (my_guilds_activity : follows.target_id::uuid).
  const APPLIED = (name: string, path: string) => {
    const before = functionBody(read(path), name);
    return name === "my_guilds_activity"
      ? before.replace("SELECT f.target_id FROM follows", "SELECT f.target_id::uuid FROM follows")
      : before;
  };

  it("reprend chaque fonction de sa dernière définition, telle que Lovable l'a appliquée", () => {
    for (const [name, path] of Object.entries(BEFORE)) {
      expect(latestDefinitionFile(name, "20270119590000_guild_stewardship.sql"), name).toBe(path);
      expect(APPLIED(name, path), name).toBe(drizzleDefinition(name, "0227"));
    }
  });

  it("ne fait qu'ajouter des lignes aux fonctions reprises, et le retour arrière les remet", () => {
    for (const [name, path] of Object.entries(BEFORE)) {
      const before = APPLIED(name, path);
      const now = fn(SQL, name).split("\n");
      let at = 0;
      for (const l of before.split("\n")) {
        at = now.indexOf(l, at) + 1;
        expect(at, `${name}: ${l}`).toBeGreaterThan(0);
      }
      const added = now.length - before.split("\n").length;
      expect(added, name).toBeLessThanOrEqual(name === "my_journeys" ? 2 : 3);
      expect(fn(ROLLBACK, name)).toBe(before);
    }
  });

  it("n'ouvre aucune écriture directe, et réserve le passage à Pi aux admins de la plateforme", () => {
    expect(SQL).not.toMatch(/CREATE POLICY[^;]*FOR (INSERT|UPDATE|DELETE|ALL)/);
    for (const name of ["release_guild_to_pi", "my_stewardable_guilds"]) {
      expect(fn(SQL, name)).toContain("public.has_role(v_uid, 'admin') OR public.is_platform_superadmin(v_uid)");
    }
    expect(fn(SQL, "release_guild_to_pi")).toContain("public.is_guild_admin(g.id, v_uid)");
    expect(fn(SQL, "release_guild_to_pi")).toContain("user_guild_plans");
    expect(SQL).toContain("REVOKE ALL ON FUNCTION public.end_guild_stewardship(uuid, uuid) FROM PUBLIC, anon, authenticated;");
  });

  it("ne verrouille aucune table existante (refus 55P03 du 28/12)", () => {
    const code = SQL.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(code).not.toMatch(/REFERENCES/);
    expect([...code.matchAll(/ALTER TABLE public\.([a-z_]+)/g)].map((m) => m[1]).sort())
      .toEqual(["guild_stewardships", "platform_agents"]);
    expect(code).not.toMatch(/CREATE (UNIQUE )?INDEX[^;]* ON public\.(?!guild_stewardships|platform_agents)/);
  });

  it("a un texte, en français et en anglais, pour chaque refus", () => {
    const codes = [...new Set([...SQL.matchAll(/'stewardship\.([a-z_]+)'/g)].map((m) => m[1]))].sort();
    expect(codes).toEqual([...STEWARDSHIP_ERRORS].sort());
    for (const c of codes) {
      expect((fr.stewardship.errors as Record<string, string>)[c], c).toBeTruthy();
      expect((en.stewardship.errors as Record<string, string>)[c], c).toBeTruthy();
    }
  });
});

describe("création au nom de Pi", () => {
  it("rend la clé du refus, ou rien quand le passage à Pi réussit", async () => {
    const ok = { rpc: () => Promise.resolve({ error: null }) };
    const refused = { rpc: () => Promise.resolve({ error: { message: "stewardship.not_allowed" } }) };
    expect(await holdGuildForPi(ok, "g1")).toBeNull();
    expect(await holdGuildForPi(refused, "g1")).toBe("not_allowed");
  });

  it("un dossier peut demander « à reprendre », et le guide dit quand", () => {
    const r = parseDossier({ format: "ctg-integration/0.1", organisation: { nom: "Réseau" }, a_reprendre: true });
    expect(r.ok && r.dossier.a_reprendre).toBe(true);
    expect(INTEGRATION_GUIDE).toContain("a_reprendre: true");
  });

  it("a ses textes en français et en anglais", () => {
    for (const k of ["holdTitle", "holdHint", "holdFailed", "heldToast"]) {
      expect((fr.stewardship as Record<string, unknown>)[k], k).toBeTruthy();
      expect((en.stewardship as Record<string, unknown>)[k], k).toBeTruthy();
    }
  });
});
