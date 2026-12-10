import { describe, expect, it } from "vitest";
import { INTEGRATION_EXAMPLE, guildTypeFor, parseDossier, questStatusFor } from "@/lib/integration/format";
import { canValidate, closeMatches, decideOrganisation, NEW_GUILD, type OrgMatch } from "@/lib/integration/plan";
import { countSteps } from "@/lib/integration/apply";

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

describe("décision sur l'organisation", () => {
  it("crée une guilde quand rien n'existe", () => {
    expect(decideOrganisation([]).kind).toBe("create");
  });

  it("ajoute à une guilde de même nom que la personne administre, sans pouvoir la recréer", () => {
    const d = decideOrganisation([guild({ same: true, i_am_admin: true })], NEW_GUILD);
    expect(d.kind).toBe("link");
    expect(canValidate(d)).toBe(true);
  });

  it("fait revendiquer une fiche importée et renvoie aux administrateurs sinon", () => {
    expect(decideOrganisation([guild({ same: true, claimable: true })]).kind).toBe("claim");
    const d = decideOrganisation([guild({ same: true })]);
    expect(d.kind).toBe("ask_admins");
    expect(canValidate(d)).toBe(false);
  });

  it("propose les noms proches et suit le choix de la personne", () => {
    const close = [guild({ id: "g2", i_am_admin: true })];
    expect(closeMatches(close)).toHaveLength(1);
    expect(decideOrganisation(close).kind).toBe("create");
    expect(decideOrganisation(close, "g2").kind).toBe("link");
    expect(closeMatches([guild({ same: true }), ...close])).toHaveLength(0);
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
