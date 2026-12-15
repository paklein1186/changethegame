import { describe, expect, it } from "vitest";
import {
  bearerOfJobPosition, contractLabelKey, isMissingFunction, jobsLegacyRedirect, remoteLabelKey, structureNeedBearer, structureNeedCategory,
  structureNeedPath, CONTRACT_TYPES, REMOTE_POLICIES,
} from "../structureNeeds";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";

describe("anciennes adresses du tableau des offres d'emploi", () => {
  it("mène /jobs à « Tous les besoins »", () => {
    expect(jobsLegacyRedirect("/jobs", "")).toBe("/explore?tab=needs&scope=all");
    expect(jobsLegacyRedirect("/jobs/", "")).toBe("/explore?tab=needs&scope=all");
  });

  it("garde les autres paramètres de l'adresse", () => {
    expect(jobsLegacyRedirect("/jobs", "?utm_source=mail&q=coordination")).toBe("/explore?tab=needs&scope=all&utm_source=mail&q=coordination");
    expect(jobsLegacyRedirect("/jobs", "?tab=other&scope=me")).toBe("/explore?tab=needs&scope=all");
  });

  it("mène /jobs/<id> à la page du besoin, avec ses paramètres", () => {
    expect(jobsLegacyRedirect("/jobs/abc-123", "")).toBe("/needs/abc-123");
    expect(jobsLegacyRedirect("/jobs/abc-123/edit", "?utm_source=mail")).toBe("/needs/abc-123?utm_source=mail");
  });

  it("la page d'un besoin sans quête a une adresse sûre", () => {
    expect(structureNeedPath("a b")).toBe("/needs/a%20b");
  });
});

describe("qui porte un besoin sans quête", () => {
  it("une organisation mène à sa page", () => {
    expect(structureNeedBearer({ bearer_type: "company", bearer_id: "c1", bearer_name: "Asbl" })).toEqual({
      type: "company", name: "Asbl", link: "/companies/c1", labelKey: "structureNeeds.bearer.company",
    });
  });

  it("une structure nommée en texte libre n'a pas de lien", () => {
    expect(structureNeedBearer({ bearer_type: "named", bearer_name: " Collectif " })).toMatchObject({ type: "named", name: "Collectif", link: null });
  });

  it("une personne mène à son profil ; sans nom lisible (visiteur), pas de nom inventé", () => {
    expect(structureNeedBearer({ bearer_type: "person", bearer_id: "u1", bearer_name: null })).toMatchObject({ type: "person", name: null, link: "/users/u1" });
    expect(structureNeedBearer({ bearer_type: "inconnu", bearer_id: "u1" }).type).toBe("person");
  });

  it("lit une offre lue directement comme la liste", () => {
    expect(bearerOfJobPosition({ company_id: "c1", companies: { id: "c1", name: "Asbl" } }).link).toBe("/companies/c1");
    // organisation supprimée (cachée par sa règle de lecture) : le nom libre, sinon la personne
    expect(bearerOfJobPosition({ company_id: "c1", companies: null, organization_name: "Collectif" }).type).toBe("named");
    expect(bearerOfJobPosition({ company_id: null, created_by_user_id: "u1", creator_name: "Ana" })).toMatchObject({ type: "person", name: "Ana", link: "/users/u1" });
  });
});

describe("rangement d'un besoin sans quête", () => {
  it("un bénévolat demande des bras, un poste une compétence (même règle qu'explore_open_needs)", () => {
    expect(structureNeedCategory("volunteer")).toBe("VOLUNTEER");
    expect(structureNeedCategory("full-time")).toBe("SKILLS");
    expect(structureNeedCategory(null)).toBe("SKILLS");
  });

  it("reconnaît une fonction pas encore créée en base (code publié avant la migration)", () => {
    expect(isMissingFunction({ code: "PGRST202" })).toBe(true);
    expect(isMissingFunction({ code: "42883" })).toBe(true);
    expect(isMissingFunction({ code: "42501" })).toBe(false);
    expect(isMissingFunction(null)).toBe(false);
  });

  it("ne traduit que les valeurs connues", () => {
    expect(contractLabelKey("part-time")).toBe("structureNeeds.contract.part-time");
    expect(contractLabelKey("autre")).toBeNull();
    expect(remoteLabelKey("hybrid")).toBe("structureNeeds.remote.hybrid");
    expect(remoteLabelKey(undefined)).toBeNull();
  });

  it("chaque libellé existe en français et en anglais", () => {
    for (const dict of [fr, en] as const) {
      const sn = (dict as unknown as { structureNeeds: Record<string, Record<string, string>> }).structureNeeds;
      for (const c of CONTRACT_TYPES) expect(sn.contract[c]).toBeTruthy();
      for (const r of REMOTE_POLICIES) expect(sn.remote[r]).toBeTruthy();
      for (const b of ["company", "named", "person"]) expect(sn.bearer[b]).toBeTruthy();
    }
  });
});
