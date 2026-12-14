import { describe, expect, it } from "vitest";
import { arrangeProfileOffers, formatPrice, offerState, topicBookingHref, type ProfileService } from "../profileOffers";

const svc = (over: Partial<ProfileService>): ProfileService => ({ id: "s", title: "Atelier", is_active: true, is_draft: false, price_amount: 0, ...over });

describe("profileOffers", () => {
  it("l'état d'une offre", () => {
    expect(offerState(svc({}))).toBe("bookable");
    expect(offerState(svc({ is_active: false }))).toBe("paused");
    expect(offerState(svc({ is_draft: true }))).toBe("draft");
    expect(offerState(svc({ format: "accompagnement", is_active: false, price_amount: null }))).toBe("priceToSet");
    expect(offerState(svc({ format: "accompagnement", price_amount: 80 }))).toBe("bookable");
  });

  it("un visiteur ne voit que ce qui se réserve ; la personne voit tout", () => {
    const list = [
      svc({ id: "d", format: "decouverte" }),
      svc({ id: "a", format: "accompagnement", is_active: false, price_amount: null }),
      svc({ id: "x", title: "Taille de haies" }),
      svc({ id: "p", title: "Ancien atelier", is_active: false }),
    ];
    const visitor = arrangeProfileOffers(list, false);
    expect(visitor.formats.map((o) => o.service.id)).toEqual(["d"]);
    expect(visitor.others.map((o) => o.service.id)).toEqual(["x"]);
    const owner = arrangeProfileOffers(list, true);
    expect(owner.formats.map((o) => [o.service.id, o.state])).toEqual([["d", "bookable"], ["a", "priceToSet"]]);
    expect(owner.others.map((o) => o.state)).toEqual(["bookable", "paused"]);
  });

  it("réserver sur un sujet passe par l'échange découverte", () => {
    const { formats } = arrangeProfileOffers([svc({ id: "d", format: "decouverte" })], false);
    expect(topicBookingHref(formats, "c1")).toBe("/services/d?sujet=c1");
    expect(topicBookingHref([], "c1")).toBeNull();
  });

  it("le prix dans sa monnaie", () => {
    expect(formatPrice(0, "EUR", "fr")).toBe("free");
    expect(formatPrice(null, "EUR", "fr")).toBeNull();
    expect(formatPrice(80, "eur", "fr")?.replace(/\s/g, " ")).toBe("80,00 €".replace(/\s/g, " "));
    expect(formatPrice(50, "CHF", "en")).toContain("50");
  });
});
