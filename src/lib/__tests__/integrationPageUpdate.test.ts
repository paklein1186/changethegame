import { describe, expect, it } from "vitest";
import { pageChanges, pagePatch, pickedFields, proposedPage } from "@/lib/integration/pageUpdate";
import { decideCompany, NEW_COMPANY, type ActorMatch } from "@/lib/integration/plan";
import { countSteps, type IntegrationSelection } from "@/lib/integration/apply";

const org = {
  nom: "Réseau", type: "reseau_apprenant", site: "https://www.reseau.org/",
  presentation: { texte: "Un réseau qui apprend.", source: "site" },
  logo: { url: "https://reseau.org/logo.png", source: "site" },
  reseaux: { linkedin: "https://linkedin.com/company/reseau", source: "site" },
} as any;

describe("mettre à jour une fiche existante", () => {
  it("propose seulement ce qui diffère, et coche d'office ce qui comble un vide", () => {
    const changes = pageChanges(
      { description: "Texte écrit par les admins", logo_url: null, website_url: "http://reseau.org", linkedin_url: "" },
      proposedPage(org),
    );
    expect(changes.map((c) => c.field)).toEqual(["description", "logo_url", "linkedin_url"]);
    expect(pickedFields(changes, {})).toEqual(["logo_url", "linkedin_url"]);
  });

  it("n'écrase un champ rempli que si la personne le coche", () => {
    const changes = pageChanges({ description: "Ancien" }, proposedPage(org));
    expect(pagePatch(changes, {}).description).toBeUndefined();
    expect(pagePatch(changes, { description: true }).description).toBe("Un réseau qui apprend.");
    expect(pagePatch(changes, { logo_url: false }).logo_url).toBeUndefined();
  });

  it("écarte un logo dont l'adresse ne mène à aucune image", () => {
    expect(proposedPage(org, true).logo_url).toBeNull();
  });

  it("compte une écriture par fiche mise à jour", () => {
    const base: IntegrationSelection = { presentation: false, territory: false, quests: [] };
    expect(countSteps({ ...base, pageUpdates: { guild: { logo_url: "x" } } }, false)).toBe(2);
    expect(countSteps({ ...base, pageUpdates: { guild: {} } }, false)).toBe(1);
    expect(countSteps({ ...base, holder: "les_deux", pageUpdates: { guild: { logo_url: "x" }, company: { description: "y" } } }, false)).toBe(3 + 2);
  });
});

describe("organisation porteuse de même nom", () => {
  const m = (p: Partial<ActorMatch>): ActorMatch => ({ idx: 0, entity_type: "COMPANY", id: "c1", name: "X", i_am_admin: true, ...p });
  it("est reprise par défaut, écartée si ce n'est pas la même, remplacée par celle que la personne choisit", () => {
    expect(decideCompany([m({})]).kind).toBe("link");
    expect(decideCompany([m({})], NEW_COMPANY).kind).toBe("create");
    const chosen = decideCompany([m({}), m({ id: "c2", i_am_admin: false })], "c2");
    expect(chosen.kind === "ask_admins" && chosen.company.id).toBe("c2");
  });
});
