import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { seatQuote } from "../../../supabase/functions/_shared/seat-orders";
import fr from "../../i18n/fr.json";
import { cleanSeatCode, consentReturn, ENTITY_KINDS, joinPath, ORGANISATION_KINDS, parseReturnSites, planIsActive, planRenewal, safeSiteReturn, seatTotal, type MembershipPlanRow } from "../joinGuild";
import { isSafePortalNext, portalJoinGuildId } from "../portal";

const G = "0b1c2d3e-0000-4000-8000-000000000001";
const SQL = readFileSync("supabase/migrations/20261208090000_join_onboarding.sql", "utf8");

describe("rejoindre une guilde", () => {
  it("ne renvoie que vers le site de la guilde, en https", () => {
    const site = "https://www.exemple.org";
    expect(safeSiteReturn("https://exemple.org/adherer?x=1", site)).toBe("https://exemple.org/adherer?x=1");
    expect(safeSiteReturn("https://new.exemple.org/", site)).toBe("https://new.exemple.org/");
    for (const bad of ["http://exemple.org/", "https://exemple.org.evil.net/", "https://exemple.org@evil.net/", "javascript:alert(1)", null]) expect(safeSiteReturn(bad, site)).toBeNull();
    expect(safeSiteReturn("https://exemple.org/", null)).toBeNull();
    // Sites ajoutés par les admins : « org » seul n'en est pas un, il ouvrirait tous les sites en .org.
    const others = parseReturnSites("essai.net\nhttps://www.Autre.be/page, org  essai.net");
    expect(others).toEqual(["https://essai.net", "https://autre.be"]);
    expect(safeSiteReturn("https://essai.net/membre", site, others)).toBe("https://essai.net/membre");
    expect(safeSiteReturn("https://faux-essai.net/", site, others)).toBeNull();
  });

  it("reprend la page après le lien de connexion, avec le siège et le retour, et rien d'autre", () => {
    const retour = "https://exemple.org/merci?a=1&b=2";
    for (const next of [joinPath(G), joinPath(G, { retour }), joinPath(G, { siege: "ABCD-EFGH-JKMN" }), joinPath(G, { siege: "ABCD-EFGH-JKMN", retour })]) {
      expect(isSafePortalNext(next)).toBe(true);
      expect(portalJoinGuildId(next)).toBe(G);
    }
    expect(new URLSearchParams(joinPath(G, { siege: "AB", retour }).split("?")[1]).get("retour")).toBe(retour);
    for (const bad of [`/rejoindre/${G}/../../settings`, `//evil.net/rejoindre/${G}`, `/rejoindre/${G}?autre=1`]) expect(isSafePortalNext(bad)).toBe(false);
    expect(portalJoinGuildId("/.lovable/oauth/consent?authorization_id=abc")).toBeNull();
    expect(isSafePortalNext(joinPath(G, { siege: cleanSeatCode(" abcd-efgh<script>&x=1 ") }))).toBe(true);
  });

  it("annonce le même montant que le serveur", () => {
    for (const forEntity of [true, false]) for (const alreadyMember of [true, false]) for (const members of [0, 1, 4]) for (const tiers of [0, 3, 500]) {
      const shown = seatTotal(10000, { forEntity, members, tiers, alreadyMember });
      const server = seatQuote(10000, { hasEntity: forEntity, members, tiers, alreadyMember });
      expect(shown.ok).toBe(server.ok);
      if (server.ok) expect([shown.quantity, shown.amountCents]).toEqual([server.quantity, server.amountCents]);
    }
  });

  it("propose les natures que la base accepte, toutes traduites", () => {
    for (const k of ENTITY_KINDS) expect(fr.joinGuild.kinds[k]).toBeTruthy();
    for (const k of ORGANISATION_KINDS) expect(SQL).toContain(`WHEN '${k}' THEN '`);
    expect(SQL).toContain("v_kind IN ('lieu', 'reseau', 'collectif')");
  });

  it("reconnaît une formule en cours", () => {
    const p = { status: "active", current_period_end: "2027-01-01T00:00:00Z", membership_expires_at: null as string | null };
    expect(planIsActive(p, Date.parse("2026-12-03"))).toBe(true);
    expect(planIsActive(p, Date.parse("2027-01-02"))).toBe(false);
    expect(planIsActive({ ...p, status: "canceled" }, Date.parse("2026-12-03"))).toBe(false);
  });
});

describe("retour vers l'accueil d'un site sœur", () => {
  it("n'accepte que la page de connexion, avec un identifiant de demande", () => {
    expect(consentReturn("/.lovable/oauth/consent?authorization_id=qhwbwmc6qaq6orqpovx66l27p4sszmo4")).toBe("/.lovable/oauth/consent?authorization_id=qhwbwmc6qaq6orqpovx66l27p4sszmo4");
    expect(consentReturn("https://evil.example/.lovable/oauth/consent?authorization_id=x")).toBeNull();
    expect(consentReturn("//evil.example/.lovable/oauth/consent?authorization_id=x")).toBeNull();
    expect(consentReturn("/.lovable/oauth/consent?authorization_id=x&next=https://evil.example")).toBeNull();
    expect(consentReturn("/me")).toBeNull();
    expect(consentReturn(null)).toBeNull();
  });
});

describe("planRenewal", () => {
  const base: MembershipPlanRow = { plan_code: "citoyen", status: "active", current_period_end: "2027-01-10T00:00:00Z", membership_expires_at: null };
  it("carte, payée par moi : renouvelée, je peux l'arrêter", () =>
    expect(planRenewal({ ...base, stripe_subscription_id: "sub_1", payer_user_id: "me", cancel_at_period_end: false }, "me")).toMatchObject({ kind: "renews", canToggle: true }));
  it("carte arrêtée : je peux la reprendre", () =>
    expect(planRenewal({ ...base, stripe_subscription_id: "sub_1", payer_user_id: "me", cancel_at_period_end: true }, "me")).toMatchObject({ kind: "stops", canToggle: true }));
  it("carte payée par quelqu'un d'autre : pas de bouton", () =>
    expect(planRenewal({ ...base, stripe_subscription_id: "sub_1", payer_user_id: "other" }, "me").canToggle).toBe(false));
  it("virement : valable jusqu'à la date, jamais renouvelé", () =>
    expect(planRenewal({ ...base, stripe_subscription_id: "virement_9", payer_user_id: "me", cancel_at_period_end: true }, "me")).toMatchObject({ kind: "until", canToggle: false }));
  it("sans date de fin", () =>
    expect(planRenewal({ ...base, current_period_end: null }, "me")).toMatchObject({ kind: "open", canToggle: false }));
});
