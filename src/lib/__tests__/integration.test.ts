import { describe, expect, it } from "vitest";
import { INTEGRATION_EXAMPLE, guildTypeFor, parseDossier, questNatureFor, questStatusFor } from "@/lib/integration/format";
import { canValidate, decideOrganisation, orgOptions, decideProject, NEW_GUILD, NEW_QUEST, projectMatches, type OrgMatch, type ProjectMatch } from "@/lib/integration/plan";
import { addsNeeds, countSteps } from "@/lib/integration/apply";

const guild = (over: Partial<OrgMatch>): OrgMatch => ({
  id: "g1", name: "Réseau apprenant", website_url: null, town: null, same: false, i_am_admin: false, claimable: false, ...over,
});

describe("dossier d'intégration", () => {
  it("lit l'exemple publié et garde l'avancement à part", () => {
    const r = parseDossier({ ...INTEGRATION_EXAMPLE, _progress: { guild_id: "g1" } });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.dossier.quetes[0].besoins[0].categorie).toBe("SKILLS");
      expect(r.progress.guild_id).toBe("g1");
    }
  });

  it("met des valeurs par défaut sans rien inventer", () => {
    const r = parseDossier({ format: "ctg-integration/0.1", organisation: { nom: "Réseau" } });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.dossier.organisation.type).toBe("reseau_apprenant");
      expect(r.dossier.organisation.presentation).toBeUndefined();
      expect(r.dossier.quetes).toEqual([]);
    }
  });

  it("refuse un autre format, une organisation sans nom ou une catégorie inconnue", () => {
    expect(parseDossier({ format: "autre/1", organisation: { nom: "R" } }).ok).toBe(false);
    expect(parseDossier({ format: "ctg-integration/0.1", organisation: { nom: " " } }).ok).toBe(false);
    const bad = parseDossier({ format: "ctg-integration/0.1", organisation: { nom: "R" }, quetes: [{ titre: "Q", besoins: [{ titre: "B", categorie: "ARGENT" }] }] });
    expect(bad.ok).toBe(false);
    if (bad.ok === false) expect(bad.problems[0]).toContain("quetes.0.besoins.0.categorie");
  });

  it("garde les éléments des lots suivants sans les valider", () => {
    const r = parseDossier({ format: "ctg-integration/0.1", organisation: { nom: "R" }, invitations: [{ email: "a@b.c" }] });
    expect(r.ok && (r.dossier as any).invitations.length).toBe(1);
  });

  it("traduit le type d'organisation et l'état des projets", () => {
    expect(guildTypeFor("reseau_apprenant")).toBe("NETWORK");
    expect(guildTypeFor("collectif")).toBe("COLLECTIVE");
    expect(guildTypeFor("association")).toBe("GUILD");
    expect(questStatusFor("en_cours")).toBe("IN_PROGRESS");
    expect(questStatusFor("idee")).toBe("IDEA");
  });
});

describe("images, réseaux et classement", () => {
  const org = INTEGRATION_EXAMPLE.organisation;
  const withOrg = (over: Record<string, unknown>) => parseDossier({ ...INTEGRATION_EXAMPLE, organisation: { ...org, ...over } });
  const problems = (r: ReturnType<typeof parseDossier>) => ("problems" in r ? r.problems.join(" | ") : "");

  it("lit le logo, les réseaux, les thèmes et la vitrine de l'exemple", () => {
    const r = parseDossier(INTEGRATION_EXAMPLE);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.dossier.organisation.logo?.url).toMatch(/^https:/);
    expect(r.dossier.organisation.reseaux?.linkedin).toContain("linkedin.com");
    expect(r.dossier.quetes[0].dimensions).toContain("territorial");
    expect(r.dossier.quetes[0].vitrine?.raison).toBeTruthy();
  });

  it("refuse une image générée ou sans https", () => {
    expect(problems(withOrg({ logo: { url: "https://api.dicebear.com/7.x/shapes/svg?seed=x" } }))).toContain("generated image");
    expect(problems(withOrg({ logo: { url: "http://exemple.org/logo.png" } }))).toContain("https");
  });

  it("n'accepte un réseau social qu'à son adresse", () => {
    expect(problems(withOrg({ reseaux: { linkedin: "https://evil.example/linkedin.com/x" } }))).toContain("linkedin.com");
    expect(withOrg({ reseaux: { x: "https://twitter.com/exemple", instagram: "https://instagram.com/exemple" } }).ok).toBe(true);
  });

  it("limite les thèmes à cinq et traduit la nature", () => {
    expect(problems(withOrg({ thematiques: ["a", "b", "c", "d", "e", "f"] }))).toContain("thematiques");
    expect(questNatureFor("methode")).toBe("METHODOLOGY");
    expect(questNatureFor("mission")).toBe("MISSION");
    expect(questNatureFor("projet")).toBe("PROJECT");
  });
});

describe("décision sur l'organisation", () => {
  it("crée une guilde quand rien n'existe", () => {
    expect(decideOrganisation([]).kind).toBe("create");
  });

  it("ajoute par défaut à une guilde de même nom que la personne administre", () => {
    const d = decideOrganisation([guild({ same: true, i_am_admin: true })]);
    expect(d.kind).toBe("link");
    expect(canValidate(d)).toBe(true);
  });

  it("crée une nouvelle guilde quand la personne dit que ce n'est pas la même", () => {
    expect(decideOrganisation([guild({ same: true, i_am_admin: true })], NEW_GUILD).kind).toBe("create");
  });

  it("suit une guilde choisie par la personne plutôt que celle de même nom", () => {
    const d = decideOrganisation([guild({ same: true }), guild({ id: "g9", i_am_admin: true })], "g9");
    expect(d.kind === "link" && d.guild.id).toBe("g9");
  });

  it("fait revendiquer une fiche importée et renvoie aux administrateurs sinon", () => {
    expect(decideOrganisation([guild({ same: true, claimable: true })]).kind).toBe("claim");
    const d = decideOrganisation([guild({ same: true })]);
    expect(d.kind).toBe("ask_admins");
    expect(canValidate(d)).toBe(false);
  });

  it("propose les noms proches et suit le choix de la personne", () => {
    const close = [guild({ id: "g2", i_am_admin: true })];
    expect(orgOptions(close)).toHaveLength(1);
    expect(decideOrganisation(close).kind).toBe("create");
    expect(decideOrganisation(close, "g2").kind).toBe("link");
    expect(orgOptions([...close, guild({ id: "g1", same: true })]).map((m) => m.id)).toEqual(["g1", "g2"]);
  });
});

describe("avancement", () => {
  it("compte la guilde, le territoire, les quêtes et les besoins retenus", () => {
    const quests = [
      { on: true, visible: true, title: "A", description: "", needs: [true, false, true] },
      { on: false, visible: true, title: "B", description: "", needs: [true] },
    ];
    expect(countSteps({ presentation: true, territory: true, quests }, true)).toBe(1 + 1 + 1 + 2);
    expect(countSteps({ presentation: true, territory: true, quests }, false)).toBe(1 + 1 + 2);
  });
});

describe("projets qui existent déjà", () => {
  const m = (p: Partial<ProjectMatch>): ProjectMatch => ({ idx: 0, kind: "quest", id: "q", name: "X", status: "OPEN", i_am_admin: false, ...p });

  it("rattache par défaut, à une guilde avant une quête, à une quête en cours avant une terminée", () => {
    const all = [m({ id: "done", status: "COMPLETED" }), m({ id: "open" }), m({ id: "g", kind: "guild", status: null }), m({ id: "other", idx: 1 })];
    expect(projectMatches(all, 0).map((x) => x.id)).toEqual(["g", "open", "done"]);
    expect(decideProject(projectMatches(all, 0)).kind).toBe("link_guild");
    expect(decideProject(projectMatches(all, 0), "open")).toMatchObject({ kind: "link_quest", match: { id: "open" } });
  });

  it("crée quand rien ne correspond ou quand la personne le choisit", () => {
    expect(decideProject([]).kind).toBe("create");
    expect(decideProject([m({})], NEW_QUEST).kind).toBe("create");
  });

  it("ne rattache jamais un projet à la guilde du dossier elle-même", () => {
    expect(projectMatches([m({ id: "own", kind: "guild" })], 0, "own")).toEqual([]);
  });

  it("n'ajoute les besoins qu'à une quête créée ou administrée", () => {
    const q = { on: true, visible: true, title: "t", description: "", needs: [true, true] };
    expect(addsNeeds(q)).toBe(true);
    expect(addsNeeds({ ...q, link: { kind: "quest", id: "q", i_am_admin: true } })).toBe(true);
    expect(addsNeeds({ ...q, link: { kind: "quest", id: "q", i_am_admin: false } })).toBe(false);
    expect(addsNeeds({ ...q, link: { kind: "guild", id: "g", i_am_admin: true } })).toBe(false);
    expect(countSteps({ presentation: false, territory: false, quests: [{ ...q, link: { kind: "guild", id: "g", i_am_admin: true } }] }, false)).toBe(2);
  });
});
