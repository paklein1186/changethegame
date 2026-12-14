import { describe, expect, it } from "vitest";
import { closestOffer, notesWithTopics, serviceFormat, toggleTopic, topicFromSearch, topicsBySector } from "@/lib/serviceFormats";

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

describe("topicsBySector", () => {
  it("groups booking topics by confirmed sector, unsorted ones last", () => {
    const groups = topicsBySector([
      { id: "a", sector_topic_id: "ia", sector_confirmed: true },
      { id: "b", sector_topic_id: "terr", sector_confirmed: true },
      { id: "c", sector_topic_id: "terr", sector_confirmed: true },
      { id: "d", sector_topic_id: "ia", sector_confirmed: false },
      { id: "e" },
    ]);
    expect(groups.map((g) => [g.sectorId, g.topics.map((x) => x.id)])).toEqual([
      ["terr", ["b", "c"]], ["ia", ["a"]], [null, ["d", "e"]],
    ]);
  });
});

describe("plusieurs sujets pour une demande", () => {
  it("garde l'ordre des choix : le premier reste le sujet principal", () => {
    expect(toggleTopic(toggleTopic(["a"], "b"), "c")).toEqual(["a", "b", "c"]);
    expect(toggleTopic(["a", "b", "c"], "a")).toEqual(["b", "c"]);
  });
  it("rappelle les autres sujets en tête du message, et ne change rien avec un seul sujet", () => {
    expect(notesWithTopics(" Bonjour ", [], "Autres sujets souhaités :")).toBe("Bonjour");
    expect(notesWithTopics("", [], "Autres sujets souhaités :")).toBeNull();
    expect(notesWithTopics("Bonjour", ["Facilitation", "IA"], "Autres sujets souhaités :"))
      .toBe("Autres sujets souhaités : Facilitation, IA\n\nBonjour");
    expect(notesWithTopics("", ["IA"], "Autres sujets souhaités :")).toBe("Autres sujets souhaités : IA");
  });
});
