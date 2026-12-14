import { describe, expect, it } from "vitest";
import { exploreLegacyRedirect, opportunitiesPageRedirect } from "../exploreTabs";
import { MILESTONE_ROUTES } from "../milestoneRoutes";

describe("anciennes adresses de l'onglet Opportunités", () => {
  it("mène l'onglet retiré et ses variantes à Besoins", () => {
    for (const search of ["?tab=jobs", "?tab=jobs&sub=opportunities", "?tab=opportunities", "?tab=opportunites", "?tab=Opportunities", "tab=jobs"]) {
      expect(exploreLegacyRedirect(search)).toBe("/explore?tab=needs");
    }
  });

  it("garde les autres paramètres de l'adresse (suivi de campagne, besoin à proposer)", () => {
    expect(exploreLegacyRedirect("?tab=jobs&utm_source=mail&offer=n1")).toBe("/explore?tab=needs&utm_source=mail&offer=n1");
  });

  it("laisse les onglets qui existent encore", () => {
    for (const search of ["", "?tab=needs", "?tab=services", "?tab=courses", "?tab=matchmaker", "?tab=guilds"]) {
      expect(exploreLegacyRedirect(search)).toBeNull();
    }
  });

  it("mène l'ancienne page /opportunities à Besoins, avec ses paramètres", () => {
    expect(opportunitiesPageRedirect("")).toBe("/explore?tab=needs");
    expect(opportunitiesPageRedirect("?utm_source=landing")).toBe("/explore?tab=needs&utm_source=landing");
    expect(opportunitiesPageRedirect("?tab=jobs&sub=opportunities")).toBe("/explore?tab=needs");
  });

  it("plus aucun lien interne ne vise l'onglet retiré", () => {
    for (const { to } of Object.values(MILESTONE_ROUTES)) {
      expect(to.startsWith("/explore") ? exploreLegacyRedirect(to.slice(to.indexOf("?"))) : null).toBeNull();
      expect(to).not.toBe("/opportunities");
    }
  });
});
