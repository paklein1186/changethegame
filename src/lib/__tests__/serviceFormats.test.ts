import { describe, expect, it } from "vitest";
import { closestOffer, serviceFormat, topicFromSearch } from "@/lib/serviceFormats";

describe("formats de services", () => {
  it("reconnaît les formats", () => {
    expect(serviceFormat({ format: "decouverte" })).toBe("decouverte");
    expect(serviceFormat({ format: "autre" })).toBeNull();
    expect(serviceFormat(null)).toBeNull();
  });

  it("ne garde un sujet de l'adresse que s'il fait partie des compétences proposées", () => {
    expect(topicFromSearch("?sujet=c1", ["c1", "c2"])).toBe("c1");
    expect(topicFromSearch("?sujet=c9", ["c1"])).toBeNull();
    expect(topicFromSearch("", ["c1"])).toBeNull();
  });

  it("signale une offre proche, pas une offre différente", () => {
    const offers = [{ title: "Facilitation d'intelligence collective", kind: "skill" as const }, { title: "Atelier vélo", kind: "service" as const }];
    expect(closestOffer("Facilitation intelligence collective", offers)?.title).toBe("Facilitation d'intelligence collective");
    expect(closestOffer("atelier vélo", offers)?.kind).toBe("service");
    expect(closestOffer("Comptabilité associative", offers)).toBeNull();
    expect(closestOffer("ab", offers)).toBeNull();
  });
});
