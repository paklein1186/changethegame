import { describe, expect, it } from "vitest";
import { actorPath, actorsByKind, clusterPlaces, mainPlaces, normalizeTopicOverview, type TopicActor, type TopicPlace } from "@/lib/topicOverview";

describe("normalizeTopicOverview", () => {
  it("stays empty without an answer", () => {
    const o = normalizeTopicOverview(null);
    expect(o.places).toEqual([]);
    expect(o.counts).toEqual({ guilds: 0, organisations: 0, quests: 0, people: 0, unplaced: 0 });
  });
  it("drops places without coordinates or without anyone", () => {
    const actors = [{ kind: "guild", id: "g", name: "G" }];
    const o = normalizeTopicOverview({ places: [
      { id: "a", name: "Lyon", latitude: "45.7", longitude: 4.8, actors },
      { id: "b", name: "Nulle part", latitude: undefined, longitude: 4.8, actors },
      { id: "c", name: "Vide", latitude: 1, longitude: 1, actors: [] },
    ] });
    expect(o.places.map((p) => p.id)).toEqual(["a"]);
    expect(o.places[0].latitude).toBe(45.7);
  });
});

describe("actors of a place", () => {
  it("groups by kind, caps the names and counts the rest", () => {
    const actors: TopicActor[] = [
      ...Array.from({ length: 10 }, (_, i) => ({ kind: "guild" as const, id: `g${i}`, name: `G${i}` })),
      { kind: "quest", id: "q", name: "Q" },
    ];
    const groups = actorsByKind(actors, 8);
    expect(groups.map((g) => [g.kind, g.shown.length, g.more])).toEqual([["guild", 8, 2], ["quest", 1, 0]]);
  });
  it("links each actor to its page", () => {
    expect(actorPath({ kind: "guild", id: "1", name: "" })).toBe("/guilds/1");
    expect(actorPath({ kind: "organisation", id: "1", name: "" })).toBe("/companies/1");
    expect(actorPath({ kind: "quest", id: "1", name: "" })).toBe("/quests/1");
  });
});

describe("map of the places", () => {
  const place = (id: string, latitude: number, longitude: number, n = 1): TopicPlace => ({
    id, name: id, name_i18n: null, level: "TOWN", slug: null, latitude, longitude, total: n,
    actors: Array.from({ length: n }, (_, i) => ({ kind: "guild" as const, id: `${id}${i}`, name: id })),
  });
  it("groups overlapping places around the fullest one and loses nobody", () => {
    const groups = clusterPlaces([place("a", 0, 0), place("b", 0, 1, 3), place("c", 0, 50)], (p) => ({ x: p.longitude * 10, y: 0 }));
    expect(groups.map((g) => [g.places.map((p) => p.id), g.total])).toEqual([[["b", "a"], 4], [["c"], 1]]);
  });
  it("leaves a far away place out of the opening view, not out of a short list", () => {
    const near = Array.from({ length: 10 }, (_, i) => place(`n${i}`, 46 + i / 10, 4));
    const far = place("loin", 16, -61);
    expect(mainPlaces([far, ...near]).map((p) => p.id)).not.toContain("loin");
    expect(mainPlaces([far, near[0]])).toHaveLength(2);
  });
});
