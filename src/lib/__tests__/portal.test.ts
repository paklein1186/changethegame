import { afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  PORTAL_STORAGE_KEY, clearPortal, formatPlanPrice, groupPlansByProfile, isStaleAuthorization, portalBaseDomain, portalKnownMember, isSafePortalNext, matchGuildByHost, portalHost, readPortal, savePortal, withSiteNext,
} from "../portal";

const consent = "/.lovable/oauth/consent?authorization_id=abc-123";

describe("portail des sites sœurs", () => {
  // Stockage en mémoire : selon la version de Node, le localStorage de l'environnement de test ne garde rien.
  beforeAll(() => {
    const data = new Map<string, string>();
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string): void => { data.set(k, v); }, removeItem: (k: string): void => { data.delete(k); }, clear: (): void => data.clear(), key: (): null => null, length: 0 },
    });
  });
  afterEach(() => clearPortal());

  it("reconnaît le domaine d'un site, avec ou sans www", () => {
    expect(portalHost("https://www.troistiers.space/connexion")).toBe("troistiers.space");
    expect(portalHost("https://TroisTiers.space")).toBe("troistiers.space");
    expect(portalHost("pas une adresse")).toBeNull();
    expect(portalHost(null)).toBeNull();
  });

  it("n'accepte comme suite que la page de consentement de l'application", () => {
    expect(isSafePortalNext(consent)).toBe(true);
    expect(isSafePortalNext("https://evil.example/.lovable/oauth/consent?authorization_id=x")).toBe(false);
    expect(isSafePortalNext("//evil.example")).toBe(false);
    expect(isSafePortalNext("/settings")).toBe(false);
    expect(isSafePortalNext(null)).toBe(false);
  });

  it("garde le parcours deux heures, puis l'oublie", () => {
    savePortal({ next: consent, host: "troistiers.space" }, 1_000);
    expect(readPortal(1_000 + 60_000)?.host).toBe("troistiers.space");
    expect(readPortal(1_000 + 3 * 60 * 60 * 1000)).toBeNull();
    savePortal({ next: "/ailleurs", host: null }, 1_000);
    expect(JSON.parse(window.localStorage.getItem(PORTAL_STORAGE_KEY)!).next).toBe(consent);
  });

  it("retrouve la guilde par son site web", () => {
    const guilds = [{ id: "a", website_url: "https://autre.org" }, { id: "tt", website_url: "https://www.troistiers.space" }];
    expect(matchGuildByHost(guilds, "troistiers.space")?.id).toBe("tt");
    expect(matchGuildByHost(guilds, "inconnu.org")).toBeNull();
  });

  it("reconnaît aussi les sous-domaines du site, comme une version d'essai", () => {
    const guilds = [{ id: "tt", website_url: "https://www.troistiers.space" }, { id: "autre", website_url: "https://space.org" }];
    expect(portalBaseDomain("new.troistiers.space")).toBe("troistiers.space");
    expect(matchGuildByHost(guilds, "new.troistiers.space")?.id).toBe("tt");
    expect(matchGuildByHost(guilds, "nottroistiers.space")).toBeNull();
    expect(matchGuildByHost(guilds, "troistiers.space.evil.org")).toBeNull();
    const nested = [...guilds, { id: "essai", website_url: "https://new.troistiers.space" }];
    expect(matchGuildByHost(nested, "new.troistiers.space")?.id).toBe("essai");
  });

  it("affiche le prix d'une formule", () => {
    expect(formatPlanPrice({ base_amount_cents: 3000, currency: "eur", billing_interval: "year" }).replace(/\s/g, " ")).toBe("30 € / an");
    expect(formatPlanPrice({ base_amount_cents: 450, currency: "eur", billing_interval: "month" }).replace(/\s/g, " ")).toBe("4,50 € / mois");
    expect(formatPlanPrice({ base_amount_cents: null, currency: "eur", billing_interval: "year" })).toBe("");
  });

  it("ajoute la page suivante du site à l'adresse de retour", () => {
    const back = withSiteNext("https://www.troistiers.space/auth/callback?code=c&state=s", "/adherer?formule=citoyen");
    const u = new URL(back);
    expect(u.searchParams.get("code")).toBe("c");
    expect(u.searchParams.get("ctg_suite")).toBe("/adherer?formule=citoyen");
    expect(withSiteNext("https://x.org/cb?code=c", null)).toBe("https://x.org/cb?code=c");
  });

  it("regroupe les formules par profil, sans mélanger qui l'on est et ce que l'on paie", () => {
    const plans = [
      { code: "citoyen", badge_codes: ["citoyen_soutenant"] },
      { code: "accompagnant_freelance", badge_codes: ["accompagnant"] },
      { code: "accompagnant_structure", badge_codes: ["accompagnant"] },
      { code: "lieu_petit", badge_codes: ["membre_lieu"] },
      { code: "sans_badge", badge_codes: null },
    ];
    const groups = groupPlansByProfile(plans);
    expect(groups.map((g) => g.code)).toEqual(["citoyen_soutenant", "accompagnant", "membre_lieu", "plan:sans_badge"]);
    expect(groups[1].plans.map((p) => p.code)).toEqual(["accompagnant_freelance", "accompagnant_structure"]);
  });

  it("après la conversion des packs, les formules « Adhérent » forment un seul profil et l'accompagnement reste à part", () => {
    // Badges tels que la migration 20261213090000 les laisse (triés) : accompagnant passe avant adherent.
    const plans = [
      { code: "citoyen", badge_codes: ["adherent"] },
      { code: "accompagnant_freelance", badge_codes: ["accompagnant", "adherent"] },
      { code: "lieu_petit", badge_codes: ["adherent"] },
      { code: "allie", badge_codes: ["adherent"] },
    ];
    const groups = groupPlansByProfile(plans);
    expect(groups.map((g) => g.code)).toEqual(["adherent", "accompagnant"]);
    expect(groups[0].plans.map((p) => p.code)).toEqual(["citoyen", "lieu_petit", "allie"]);
  });
});

describe("retour vers un site sœur", () => {
  it("ne rejoue l'accueil que pour qui n'est pas encore membre avec un nom", () => {
    expect(portalKnownMember(2, "Camille")).toBe(true);
    expect(portalKnownMember(5, "Camille")).toBe(true);
    expect(portalKnownMember(1, "Camille")).toBe(false);
    expect(portalKnownMember(2, "  ")).toBe(false);
    expect(portalKnownMember(null, "Camille")).toBe(false);
  });

  it("reconnaît une demande de connexion périmée", () => {
    expect(isStaleAuthorization("authorization not found")).toBe(true);
    expect(isStaleAuthorization("Authorization request has expired")).toBe(true);
    expect(isStaleAuthorization("network error")).toBe(false);
    expect(isStaleAuthorization(null)).toBe(false);
  });
});
