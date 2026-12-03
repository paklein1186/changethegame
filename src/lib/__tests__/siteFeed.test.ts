import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { feedQuests, shownInFeed } from "../../../supabase/functions/_shared/site-feed";
import { effectiveScopes, requireEconomy, scopesForNewKey } from "../../../supabase/functions/_shared/mcp-scopes";

type Level = "full" | "teaser" | "none";
const levels = (map: Record<string, Level>) => async (ids: string[]): Promise<Record<string, Level>> =>
  Object.fromEntries(ids.map((id) => [id, map[id] ?? "none"]));

describe("flux public des sites", () => {
  it("suit le choix du propriétaire, sans jamais montrer un brouillon", () => {
    expect(shownInFeed({ web_visibility_override: "inherit" }, true)).toBe(true);
    expect(shownInFeed({}, false)).toBe(false);
    expect(shownInFeed({ web_visibility_override: "force_visible" }, false)).toBe(true);
    expect(shownInFeed({ web_visibility_override: "force_hidden" }, true)).toBe(false);
    expect(shownInFeed({ web_visibility_override: "force_visible", is_draft: true }, true)).toBe(false);
  });

  it("ne garde que les quêtes ouvertes à tous, même si le site les affiche toutes", async () => {
    const quests = [{ id: "ouverte" }, { id: "membres" }, { id: "cachee" }, { id: "ouverte" }, { id: "brouillon", is_draft: true }];
    const out = await feedQuests(quests, true, levels({ ouverte: "full", membres: "teaser", cachee: "none", brouillon: "full" }));
    expect(out.map((q) => q.id)).toEqual(["ouverte"]);
  });

  it("interroge la base par lots de 200 et ne publie rien si elle ne répond pas", async () => {
    const quests = Array.from({ length: 450 }, (_, i) => ({ id: `q${i}` }));
    const ask = vi.fn(async (ids: string[]): Promise<Record<string, Level>> => Object.fromEntries(ids.map((id) => [id, "full" as Level])));
    expect(await feedQuests(quests, true, ask)).toHaveLength(450);
    expect(ask.mock.calls.map(([ids]) => ids.length)).toEqual([200, 200, 50]);
    await expect(feedQuests(quests, true, async () => { throw new Error("indisponible"); })).rejects.toThrow("indisponible");
  });

  it("les trois flux passent par ce filtre", () => {
    for (const fn of ["site-feed", "website-feed", "public-website"]) {
      const source = readFileSync(`supabase/functions/${fn}/index.ts`, "utf8");
      expect(source).toContain("await feedQuests(");
      expect(source).toContain("const vis = shownInFeed;");
    }
  });
});

describe("droits des clés MCP de guilde", () => {
  it("donne la lecture seule par défaut, et l'XP et les $CTG seulement sur demande explicite", () => {
    expect(scopesForNewKey(undefined)).toEqual(["read"]);
    expect(scopesForNewKey(["write"])).toEqual(["read", "write"]);
    expect(scopesForNewKey(["write", "economy"])).toEqual(["read", "write", "economy"]);
    expect(scopesForNewKey(["economy", "admin"])).toEqual(["read"]);
  });

  it("réduit à la lecture la clé d'une personne qui n'administre plus la guilde", () => {
    expect(effectiveScopes(["read", "write", "economy"], false)).toEqual(["read"]);
    expect(effectiveScopes(["read", "write"], true)).toEqual(["read", "write"]);
  });

  it("une clé d'écriture ne distribue ni XP ni $CTG", () => {
    expect(() => requireEconomy(["read", "write"])).toThrow("economy");
    expect(() => requireEconomy(["read", "write", "economy"])).not.toThrow();
    const source = readFileSync("supabase/functions/guild-mcp/index.ts", "utf8");
    for (const tool of ["award_xp", "transfer_ctg"]) {
      const start = source.indexOf(`name: "${tool}"`);
      expect(source.slice(start, source.indexOf("server.tool(", start))).toContain("requireEconomy(ctx.scopes)");
    }
  });
});
