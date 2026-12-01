import { describe, expect, it } from "vitest";
import { describeLieu } from "../../../supabase/functions/_shared/place-description";

// La présentation d'un lieu importé ne contient que ce que l'agent en dit : jamais de phrase type.
describe("describeLieu", () => {
  it("reste vide quand l'agent n'a aucune synthèse publique", () => {
    expect(describeLieu({ tiers_lieu: "Foster Farm", commune: "Forest", region: "Bruxelles", categories: ["Agriculture"] }, "Space2")).toBeNull();
    expect(describeLieu({ resume: "  ", activites: [], publics: {} }, "Space2")).toBeNull();
  });

  it("n'écrit jamais de texte de remplissage", () => {
    const filler = /compl[ée]tion|appara[îi]tra|bient[ôo]t|à venir|en cours|placeholder|lorem/i;
    for (const lieu of [{}, { commune: "Namur" }, { resume: "Café associatif." }, { besoins: ["bénévoles"] }]) {
      expect(describeLieu(lieu, "Space2") ?? "").not.toMatch(filler);
    }
  });

  it("reprend la synthèse et les sections renseignées, avec la source", () => {
    const text = describeLieu({ resume: "Ferme urbaine.", projets: "Serre partagée", competences: ["maraîchage", "compost"] }, "Space2");
    expect(text).toBe("Ferme urbaine.\n\nProjets : Serre partagée\nCompétences : maraîchage, compost\n\nSource : Space2.");
  });
});
