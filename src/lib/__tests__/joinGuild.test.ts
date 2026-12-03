import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { badgeState, joinAudiences, joinPath, packEntityType, parseReturnSites, planIsActive, safeSiteReturn, TERRITORY_SCALES } from "../joinGuild";
import { PACK_TYPES } from "../membershipPacks";
import { isSafePortalNext, portalJoinGuildId } from "../portal";

const G = "0b1c2d3e-0000-4000-8000-000000000001";

describe("rejoindre une guilde", () => {
  it("ne renvoie que vers le site de la guilde, en https", () => {
    const site = "https://www.exemple.org";
    expect(safeSiteReturn("https://exemple.org/adherer?x=1", site)).toBe("https://exemple.org/adherer?x=1");
    expect(safeSiteReturn("https://new.exemple.org/", site)).toBe("https://new.exemple.org/");
    expect(safeSiteReturn("http://exemple.org/", site)).toBeNull();
    expect(safeSiteReturn("https://exemple.org.evil.net/", site)).toBeNull();
    expect(safeSiteReturn("https://exemple.org@evil.net/", site)).toBeNull();
    expect(safeSiteReturn("javascript:alert(1)", site)).toBeNull();
    expect(safeSiteReturn("https://exemple.org/", null)).toBeNull();
    expect(safeSiteReturn(null, site)).toBeNull();
    // Sites ajoutés par les admins : « org » seul n'en est pas un, il ouvrirait tous les sites en .org.
    const others = parseReturnSites("essai.net\nhttps://www.Autre.be/page, org  essai.net");
    expect(others).toEqual(["https://essai.net", "https://autre.be"]);
    expect(safeSiteReturn("https://essai.net/membre", site, others)).toBe("https://essai.net/membre");
    expect(safeSiteReturn("https://faux-essai.net/", site, others)).toBeNull();
  });

  it("reprend la page « Rejoindre » après le lien de connexion, et rien d'autre", () => {
    const next = joinPath(G, "https://exemple.org/merci?a=1&b=2");
    expect(isSafePortalNext(next)).toBe(true);
    expect(portalJoinGuildId(next)).toBe(G);
    expect(isSafePortalNext(joinPath(G))).toBe(true);
    expect(isSafePortalNext(`/rejoindre/${G}/../../settings`)).toBe(false);
    expect(isSafePortalNext(`//evil.net/rejoindre/${G}`)).toBe(false);
    expect(portalJoinGuildId("/.lovable/oauth/consent?authorization_id=abc")).toBeNull();
  });

  it("propose une réponse seulement si la guilde a un pack pour elle", () => {
    const packs = [{ code: "a", pack_type: "adherent" as const }, { code: "p", pack_type: "acteur_public" as const }, { code: "o", pack_type: "organisation" as const }];
    expect(joinAudiences(packs).map((a) => [a.key, a.packs.map((p) => p.code)])).toEqual([["me", ["a"]], ["organisation", ["p", "o"]]]);
    // Chaque type de pack a sa place dans le parcours.
    expect(joinAudiences(PACK_TYPES.map((pack_type) => ({ pack_type }))).flatMap((a) => a.packs)).toHaveLength(PACK_TYPES.length);
  });

  it("suit la base : entité attendue par pack, échelles du territoire, badges à valider", () => {
    expect(PACK_TYPES.map(packEntityType)).toEqual([null, "GUILD", "COMPANY", "COMPANY", "COMPANY", "COMPANY"]);
    const sql = readFileSync("supabase/migrations/20261204120000_membership_onboarding.sql", "utf8");
    expect(sql).toContain(`territory_scale IN (${TERRITORY_SCALES.map((s) => `'${s}'`).join(", ")})`);
    expect([badgeState(false, null), badgeState(true, null), badgeState(true, "accepted"), badgeState(true, "refused")]).toEqual(["active", "pending", "active", "refused"]);
  });

  it("reconnaît une formule en cours", () => {
    const p = { status: "active", current_period_end: "2027-01-01T00:00:00Z", membership_expires_at: null as string | null };
    expect(planIsActive(p, Date.parse("2026-12-03"))).toBe(true);
    expect(planIsActive(p, Date.parse("2027-01-02"))).toBe(false);
    expect(planIsActive({ ...p, status: "canceled" }, Date.parse("2026-12-03"))).toBe(false);
  });
});
