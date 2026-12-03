import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { canViewDemoFeveShowcase, demoFeveRequests, isDemoFeveEmail, summarizeDemoFeveRequests } from "../demoFeve";

describe("démo FEVE", () => {
  it("conserve exactement 27 demandes, 22 sans réponse et 9 appariements", () => {
    expect(summarizeDemoFeveRequests(demoFeveRequests)).toEqual({ requests: 27, unanswered: 22, matches: 9 });
  });

  it("reconnaît Maurice comme compte démo et exclut un compte réel", () => {
    expect(isDemoFeveEmail("demo+maurice@changethegame.xyz")).toBe(true);
    expect(isDemoFeveEmail("personne@example.com")).toBe(false);
  });

  it("réserve la présentation fictive aux comptes autorisés, même parmi les comptes connectés", () => {
    expect(canViewDemoFeveShowcase("compte-reel-123", false)).toBe(false);
    expect(canViewDemoFeveShowcase("demo-maurice-456", true)).toBe(true);
    expect(canViewDemoFeveShowcase(null, true)).toBe(false);
    expect(canViewDemoFeveShowcase(undefined, true)).toBe(false);
  });
});

describe("jeu de démonstration FEVE (fonction demo-feve-seed)", () => {
  // Lecture du source : la fonction tourne sous Deno, mais sa liste de purge doit suivre ce qu'elle crée.
  const source = readFileSync(resolve(__dirname, "../../../supabase/functions/demo-feve-seed/index.ts"), "utf8");
  const order = source.match(/const order = \[([\s\S]*?)\];/)?.[1] ?? "";
  const purged = new Set([...order.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]));

  it("purge chaque table qu'elle remplit, sinon la démo resterait visible après une purge", () => {
    const seeded = new Set([...source.matchAll(/row\("([a-z_]+)"/g)].map((m) => m[1]));
    const missing = [...seeded].filter((t) => !purged.has(t));
    expect(missing).toEqual([]);
  });

  it("retire les formations avant les guildes et organisations qui les portent", () => {
    const list = [...order.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
    for (const t of ["course_enrollments", "lessons", "course_territories", "courses"]) {
      expect(list.indexOf(t)).toBeGreaterThanOrEqual(0);
      expect(list.indexOf(t)).toBeLessThan(list.indexOf("guilds"));
      expect(list.indexOf(t)).toBeLessThan(list.indexOf("companies"));
    }
    expect(list.indexOf("lessons")).toBeLessThan(list.indexOf("courses"));
  });

  it("donne au parcours d'installation une leçon par besoin de la démo", () => {
    const lessons = [...source.matchAll(/\["([^"]+)", `/g)].map((m) => m[1]);
    for (const theme of ["foncier", "financement", "débouchés", "Bâtiment", "biosécurité", "chantiers", "plusieurs"]) {
      expect(lessons.some((title) => title.toLowerCase().includes(theme.toLowerCase()))).toBe(true);
    }
  });

  it("cite sa source dans les parcours FEVE, reformulés d'après un guide public", () => {
    expect(source).toContain("formation-agricole-pour-adulte");
    for (const key of ["feve-choisir", "feve-financer", "feve-ferme", "feve-feuille-de-route", "feve-dossier"]) expect(source).toContain(`key: "${key}"`);
    // FEVE et Ferme en Vie sont une seule organisation : ses parcours appartiennent à la guilde, pas à une fiche à part.
    expect(source).not.toMatch(/row\("companies", "company:feve"/);
    expect(source.match(/ownerType: "GUILD", guildId: fermeGuild/g)?.length).toBeGreaterThanOrEqual(7);
  });


  it("laisse FEVE seule sur le rôle de foncière : Terres Partagées n'est plus créée, seulement retirée", () => {
    expect(source).not.toMatch(/name: "Terres Partagées/);
    const seedBody = source.slice(source.indexOf("async function seed()"));
    expect(seedBody).not.toMatch(/key: "terres-partagees"/);
    expect(source).toMatch(/\["companies", "company:terres-partagees"\]/);
  });

  it("ne réécrit pas un profil de démo déjà chargé, sauf mise à jour demandée", () => {
    expect(source).toMatch(/async function profile\(key: string, name: string, values: Record<string, unknown> = \{\}, refresh = false\)/);
    expect(source).toMatch(/if \(!refresh\) \{[\s\S]*?if \(existing\)[\s\S]*?return \{ userId, email \};/);
    expect(source.match(/\}, true\);/g)?.length).toBe(1);
  });

  it("réutilise un lien déjà présent sous un autre id au lieu d'un doublon refusé par la base", () => {
    const keys = source.match(/const NATURAL_KEYS[\s\S]*?\};/)?.[0] ?? "";
    // Tout lien que la démo crée a sa clé naturelle : sinon un rattachement fait à la main bloquerait le chargement.
    for (const table of ["user_territories", "quest_territories", "guild_territories", "company_territories", "service_territories",
      "course_territories", "quest_participants", "quest_hosts", "course_enrollments", "opportunity_needs", "opportunity_matches"]) {
      expect(keys).toContain(`${table}:`);
      expect(source).toMatch(new RegExp(`row\\("${table}"`));
    }
    expect(source.match(/const NATURAL_KEYS/g)).toHaveLength(1);
    expect(source).toContain("if (found && found.id !== rowId)");
    // Les membres passent par leur propre branche, avec la même règle.
    expect(source).toContain("if (member && member.id !== rowId)");
  });
});
