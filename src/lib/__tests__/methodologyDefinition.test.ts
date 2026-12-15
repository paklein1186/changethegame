import { describe, expect, it } from "vitest";
import { METHODOLOGY_DEFINITION } from "@/lib/methodologyDefinition";
import { INTEGRATION_GUIDE, questSchema } from "@/lib/integration/format";
import { proposalItemSchema } from "@/lib/assistantProposals";
import { QUEST_NATURE_DESCRIPTIONS } from "@/lib/questTypes";
import { QuestNature } from "@/types/enums";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";

// Décision de PA du 2026-12-14 : des projets, une offre aux communes et un parcours de découverte avaient été importés
// comme « Méthodologie ». Les assistants reçoivent tous la même définition étroite.
describe("définition d'une méthodologie", () => {
  it("donne des exemples et écarte projets, offres, structures, formations et recherche", () => {
    for (const word of ["workshop format", "fresco", "game", "guide", "protocol"]) expect(METHODOLOGY_DEFINITION).toContain(word);
    for (const word of ["project", "service offer", "creation of a structure", "training course", "discovery programme", "research programme"]) {
      expect(METHODOLOGY_DEFINITION).toContain(word);
    }
    expect(METHODOLOGY_DEFINITION).toContain("When in doubt, it is not a methodology.");
  });

  it("est reprise par le guide du format d'intégration, sans choix par défaut", () => {
    expect(INTEGRATION_GUIDE).toContain(METHODOLOGY_DEFINITION);
    expect(INTEGRATION_GUIDE).toMatch(/nature methode only for such a method, never by default/);
    // Une méthodologie déjà décrite sur la plateforme n'est pas recréée comme quête.
    expect(INTEGRATION_GUIDE).toMatch(/search_methodologies first/);
  });

  it("laisse « projet » par défaut et décrit « methode » comme une exception", () => {
    const parsed = questSchema.parse({ titre: "Parcours de découverte des métiers" });
    expect(parsed.nature).toBe("projet");
    const nature = questSchema.shape.nature.description ?? "";
    expect(nature).toMatch(/^projet \(the default\)/);
    expect(nature).toMatch(/never for a project, an offer, a training or a research programme/);
  });

  it("dit aux propositions de l'assistant qu'une méthodologie n'est pas un projet", () => {
    expect(proposalItemSchema.shape.nature.description).toContain(METHODOLOGY_DEFINITION);
  });
});

type NatureHelp = Record<string, string>;
const help = (lang: unknown) => (lang as { questNatureHelp: NatureHelp }).questNatureHelp;

describe("aides à l'écran de la nature d'une quête", () => {
  const natures = Object.values(QuestNature) as QuestNature[];

  it("existent en français et en anglais pour chaque nature", () => {
    for (const lang of [fr, en].map(help)) {
      for (const n of natures) expect(lang[n], n).toBeTruthy();
      expect(lang.methodologyHint).toBeTruthy();
      expect(lang.methodologyLink).toBeTruthy();
    }
  });

  it("écartent les mêmes cas que la définition", () => {
    const hint = help(fr).methodologyHint;
    for (const word of ["projet", "offre de service", "structure", "formation", "découverte ponctuelle", "recherche"]) expect(hint).toContain(word);
  });

  it("gardent le repli anglais identique au texte anglais", () => {
    for (const n of natures) expect(QUEST_NATURE_DESCRIPTIONS[n]).toBe(help(en)[n]);
  });
});
